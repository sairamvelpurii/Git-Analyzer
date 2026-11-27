"""Tests for code chunker, embeddings, Qdrant isolation, and /api/v1/index routes."""

from __future__ import annotations

import os
import pytest
from fastapi.testclient import TestClient

# Force in-memory Qdrant and fast offline hash embeddings during unit tests
os.environ["QDRANT_URL"] = ":memory:"
os.environ["EMBEDDING_PROVIDER"] = "hash_fallback"
os.environ["AI_INTERNAL_SECRET"] = ""

from app.core.config import get_settings
from app.main import app
from app.services.chunker import chunk_file
from app.services.embeddings import HashFallbackEmbedder, get_embedding_provider
from app.services.retrieval import QdrantVectorStore, get_vector_store


@pytest.fixture(autouse=True)
def reset_caches():
    """Clear lru_cache singletons between tests so env changes apply cleanly."""
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_chunk_python_ast_preserves_functions_classes_and_lines():
    source = (
        "import os\n"
        "\n"
        "@staticmethod\n"
        "def verify_token(token: str) -> bool:\n"
        "    return len(token) > 10\n"
        "\n"
        "class AuthService:\n"
        "    def login(self, email: str) -> str:\n"
        "        return email.strip().lower()\n"
    )
    chunks = chunk_file("backend/auth.py", source, language="python")
    symbols = {c.symbol_name: c for c in chunks}

    assert "verify_token" in symbols
    assert symbols["verify_token"].chunk_type == "function"
    assert symbols["verify_token"].start_line == 3  # includes @staticmethod decorator
    assert symbols["verify_token"].end_line == 5

    assert "AuthService" in symbols
    assert symbols["AuthService"].chunk_type == "class"
    assert symbols["AuthService"].start_line == 7
    assert symbols["AuthService"].end_line == 9


def test_chunk_javascript_functions_and_sliding_fallback():
    js_code = (
        "import jwt from 'jsonwebtoken';\n\n"
        "export async function issueToken(user) {\n"
        "  return jwt.sign({ sub: user.id }, 'secret');\n"
        "}\n\n"
        "const verifySignature = (sig) => {\n"
        "  return Boolean(sig);\n"
        "};\n"
    )
    chunks = chunk_file("src/auth.js", js_code)
    names = [c.symbol_name for c in chunks]
    assert "issueToken" in names
    assert "verifySignature" in names

    # Sliding window fallback for plain config/txt files
    long_lines = "\n".join(f"KEY_{i}=value_{i}" for i in range(1, 160))
    txt_chunks = chunk_file("config.env.example", long_lines, max_chunk_lines=50, overlap_lines=10)
    assert len(txt_chunks) >= 3
    assert txt_chunks[0].chunk_type == "sliding_window"
    assert txt_chunks[0].start_line == 1
    assert txt_chunks[0].end_line == 50
    assert txt_chunks[1].start_line == 41  # 50 - 10 + 1 overlap


def test_hash_fallback_embedder_dimension_and_similarity():
    embedder = HashFallbackEmbedder(dimension=384)
    vectors = embedder.embed_texts(
        [
            "function verifyWebhookSignature(rawBody, signatureHeader) {}",
            "how is webhook signature verified?",
            "SELECT * FROM unrelated_billing_invoices;",
        ]
    )
    assert len(vectors) == 3
    assert all(len(v) == 384 for v in vectors)

    def dot(a: list[float], b: list[float]) -> float:
        return sum(x * y for x, y in zip(a, b))

    # Matching domain vocabulary should score higher than unrelated SQL text
    assert dot(vectors[0], vectors[1]) > dot(vectors[0], vectors[2])


def test_qdrant_repository_and_user_isolation():
    store = QdrantVectorStore(qdrant_url=":memory:", dimension=384)
    embedder = HashFallbackEmbedder(dimension=384)

    chunks_repo_a = chunk_file(
        "auth.py",
        "def authenticate_jwt(header: str):\n    return header.split(' ')[1]\n",
    )
    chunks_repo_b = chunk_file(
        "payments.py",
        "def authenticate_jwt(secret: str):\n    return 'other repo secret'\n",
    )

    store.upsert_chunks(
        repository_id="repo-a",
        user_id="user-1",
        commit_sha="aaaaaaa",
        branch="main",
        chunks=chunks_repo_a,
        vectors=embedder.embed_texts([c.content for c in chunks_repo_a]),
    )
    store.upsert_chunks(
        repository_id="repo-b",
        user_id="user-2",
        commit_sha="bbbbbbb",
        branch="main",
        chunks=chunks_repo_b,
        vectors=embedder.embed_texts([c.content for c in chunks_repo_b]),
    )

    query_vec = embedder.embed_query("authenticate_jwt")
    # User-1 querying repo-a must only get repo-a
    hits_a = store.search(repository_id="repo-a", user_id="user-1", query_vector=query_vec, top_k=5)
    assert len(hits_a) >= 1
    assert all(hit["file_path"] == "auth.py" for hit in hits_a)

    # Wrong userId on repo-a must return 0 results (strict tenant isolation)
    hits_wrong_user = store.search(
        repository_id="repo-a", user_id="user-2", query_vector=query_vec, top_k=5
    )
    assert hits_wrong_user == []


def test_api_index_and_delete_endpoints():
    client = TestClient(app)

    health_res = client.get("/api/v1/health")
    assert health_res.status_code == 200
    assert health_res.json()["qdrant_connected"] is True

    index_res = client.post(
        "/api/v1/index",
        json={
            "repository_id": "repo-123",
            "user_id": "user-999",
            "commit_sha": "abc1234",
            "branch": "main",
            "files": [
                {
                    "path": "src/server.py",
                    "language": "python",
                    "content": "def start_server(port: int = 8000):\n    return port\n",
                },
                {
                    "path": "README.md",
                    "language": "markdown",
                    "content": "# Git-Analyzer\n\nHelps inspect codebases.\n",
                },
            ],
        },
    )
    assert index_res.status_code == 200
    body = index_res.json()
    assert body["repository_id"] == "repo-123"
    assert body["files_processed"] == 2
    assert body["chunks_created"] >= 2

    delete_res = client.delete("/api/v1/index/repo-123", params={"user_id": "user-999"})
    assert delete_res.status_code == 200
    assert delete_res.json()["deleted"] is True

    # Confirm deletion cleared Qdrant vectors
    store = get_vector_store(get_settings())
    embedder = get_embedding_provider(get_settings())
    after_delete = store.search(
        repository_id="repo-123",
        user_id="user-999",
        query_vector=embedder.embed_query("start_server"),
        top_k=5,
    )
    assert after_delete == []


def test_qdrant_embedded_disk_persistence(tmp_path):
    db_path = tmp_path / "qdrant_store"
    embedder = HashFallbackEmbedder(dimension=384)
    chunks = chunk_file("main.py", "def ping_health():\n    return 'pong'\n")
    vectors = embedder.embed_texts([c.content for c in chunks])

    writer = QdrantVectorStore(qdrant_url=f"path:{db_path}", dimension=384)
    writer.upsert_chunks(
        repository_id="repo-disk",
        user_id="user-disk",
        commit_sha="1111111",
        branch="main",
        chunks=chunks,
        vectors=vectors,
    )
    writer.close()

    reader = QdrantVectorStore(qdrant_url=f"path:{db_path}", dimension=384)
    hits = reader.search(
        repository_id="repo-disk",
        user_id="user-disk",
        query_vector=embedder.embed_query("ping_health"),
        top_k=3,
    )
    reader.close()
    assert len(hits) == 1
    assert hits[0]["symbol_name"] == "ping_health"


def test_api_incremental_index_updates_and_removes_scoped_files():
    client = TestClient(app)

    init_res = client.post(
        "/api/v1/index",
        json={
            "repository_id": "repo-inc-1",
            "user_id": "user-inc-1",
            "commit_sha": "aaaaaaa",
            "branch": "main",
            "files": [
                {
                    "path": "src/alpha.py",
                    "language": "python",
                    "content": "def alpha_keep():\n    return 'keep'\n",
                },
                {
                    "path": "src/beta.py",
                    "language": "python",
                    "content": "def beta_old():\n    return 'old'\n",
                },
            ],
        },
    )
    assert init_res.status_code == 200
    assert init_res.json()["chunks_created"] == 2

    inc_res = client.post(
        "/api/v1/index/incremental",
        json={
            "repository_id": "repo-inc-1",
            "user_id": "user-inc-1",
            "commit_sha": "bbbbbbb",
            "branch": "main",
            "modified_files": [
                {
                    "path": "src/gamma.py",
                    "language": "python",
                    "content": "def gamma_new():\n    return 'new'\n",
                }
            ],
            "removed_paths": ["src/beta.py"],
        },
    )
    assert inc_res.status_code == 200
    body = inc_res.json()
    assert body["files_updated"] == 1
    assert body["files_removed"] == 1
    assert body["chunks_upserted"] == 1
    assert body["total_chunks"] == 2

    store = get_vector_store(get_settings())
    embedder = get_embedding_provider(get_settings())
    alpha_hits = store.search("repo-inc-1", "user-inc-1", embedder.embed_query("alpha_keep"), top_k=5)
    beta_hits = store.search("repo-inc-1", "user-inc-1", embedder.embed_query("beta_old"), top_k=5)
    assert any(h["file_path"] == "src/alpha.py" for h in alpha_hits)
    assert not any(h["file_path"] == "src/beta.py" for h in beta_hits)


def test_api_multi_branch_indexing_and_symbol_search():
    client = TestClient(app)

    # Index main branch
    client.post(
        "/api/v1/index",
        json={
            "repository_id": "repo-multi-branch",
            "user_id": "user-mb-1",
            "commit_sha": "1111111",
            "branch": "main",
            "files": [
                {
                    "path": "src/auth.py",
                    "language": "python",
                    "content": "def verify_session(token):\n    return token == 'main'\n",
                }
            ],
        },
    )

    # Index feature branch independently without erasing main
    client.post(
        "/api/v1/index",
        json={
            "repository_id": "repo-multi-branch",
            "user_id": "user-mb-1",
            "commit_sha": "2222222",
            "branch": "feature/oauth2",
            "files": [
                {
                    "path": "src/oauth.py",
                    "language": "python",
                    "content": (
                        "class OAuthClient:\n"
                        "    def exchange_code(self, code):\n"
                        "        return code.strip()\n"
                    ),
                }
            ],
        },
    )

    branches_res = client.get(
        "/api/v1/index/repo-multi-branch/branches",
        params={"user_id": "user-mb-1"},
    )
    assert branches_res.status_code == 200
    assert branches_res.json()["branches"] == ["feature/oauth2", "main"]

    # Symbol search scoped across all branches or single branch
    sym_res = client.get(
        "/api/v1/symbols",
        params={
            "repository_id": "repo-multi-branch",
            "user_id": "user-mb-1",
            "q": "OAuth",
        },
    )
    assert sym_res.status_code == 200
    sym_data = sym_res.json()
    assert sym_data["total"] == 1
    assert sym_data["symbols"][0]["symbol_name"] == "OAuthClient"
    assert sym_data["symbols"][0]["branch"] == "feature/oauth2"

    # Branch-scoped deletion only clears feature branch, keeping main intact
    del_res = client.delete(
        "/api/v1/index/repo-multi-branch",
        params={"user_id": "user-mb-1", "branch": "feature/oauth2"},
    )
    assert del_res.status_code == 200
    branches_after = client.get(
        "/api/v1/index/repo-multi-branch/branches",
        params={"user_id": "user-mb-1"},
    )
    assert branches_after.json()["branches"] == ["main"]

    insights_res = client.get(
        "/api/v1/index/repo-multi-branch/insights",
        params={"user_id": "user-mb-1"},
    )
    assert insights_res.status_code == 200
    ins = insights_res.json()
    assert ins["total_files"] == 1
    assert ins["total_chunks"] == 1
    assert ins["languages"][0]["language"] == "python"
    assert ins["directories"][0]["directory"] == "src"
    assert ins["symbol_breakdown"]["function"] == 1
