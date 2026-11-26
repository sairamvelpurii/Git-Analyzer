"""Swappable local embedding provider abstraction for code vector indexing.

Default production provider uses `fastembed` (`sentence-transformers/all-MiniLM-L6-v2`
by default, 384 dimensions) so embeddings run completely free on CPU via ONNX
without installing a ~2GB PyTorch/CUDA runtime. Tests and offline environments
can also select `hash_fallback` to produce deterministic 384-d unit vectors.
"""

from __future__ import annotations

import hashlib
import math
import re
from abc import ABC, abstractmethod
from functools import lru_cache

from app.core.config import Settings, get_settings


class EmbeddingProvider(ABC):
    """Unified interface implemented by all embedding backends."""

    @property
    @abstractmethod
    def dimension(self) -> int:
        """Vector dimensionality expected by Qdrant."""

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Human-readable identifier of the loaded embedding model."""

    @abstractmethod
    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Encode multiple document chunks into normalized float vectors."""

    def embed_query(self, text: str) -> list[float]:
        """Encode a single search query into a normalized float vector."""
        vectors = self.embed_texts([text])
        return vectors[0] if vectors else [0.0] * self.dimension


class FastEmbedProvider(EmbeddingProvider):
    """Lightweight ONNX CPU embedder powered by `fastembed`."""

    def __init__(self, model_name: str, dimension: int = 384) -> None:
        self._model_name = model_name
        self._dimension = dimension
        self._model = None

    def _get_model(self):
        # Lazy initialization keeps module import fast until first embedding call
        if self._model is None:
            from fastembed import TextEmbedding

            self._model = TextEmbedding(model_name=self._model_name)
        return self._model

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_name(self) -> str:
        return self._model_name

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_model()
        raw_vectors = model.embed(texts)
        return [vec.tolist() for vec in raw_vectors]


class SentenceTransformerProvider(EmbeddingProvider):
    """Optional HuggingFace SentenceTransformers provider for GPU/custom checkpoints."""

    def __init__(self, model_name: str, dimension: int = 384) -> None:
        self._model_name = model_name
        self._dimension = dimension
        self._model = None

    def _get_model(self):
        if self._model is None:
            from sentence_transformers import SentenceTransformer

            self._model = SentenceTransformer(self._model_name)
        return self._model

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_name(self) -> str:
        return self._model_name

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_model()
        vectors = model.encode(texts, normalize_embeddings=True)
        return [vec.tolist() for vec in vectors]


class HashFallbackEmbedder(EmbeddingProvider):
    """Deterministic lexical hash embedder for unit tests and air-gapped dev.

    Maps code identifiers, snake/camel parts, and token bigrams into a unit-norm
    fixed-dimension vector so cosine similarity meaningfully ranks matching symbols
    without network calls or large model weights.
    """

    _TOKEN_SPLIT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")
    _CAMEL_BOUNDARY = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")

    def __init__(self, model_name: str = "hash-fallback-384", dimension: int = 384) -> None:
        self._model_name = model_name
        self._dimension = dimension

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_name(self) -> str:
        return self._model_name

    def _tokenize(self, text: str) -> list[str]:
        tokens: list[str] = []
        for raw in self._TOKEN_SPLIT.findall(text):
            lowered = raw.lower()
            tokens.append(lowered)
            # Also index split camelCase / snake_case subwords (e.g. fetchPullRequest -> pull, request)
            subwords = [
                part.lower()
                for part in self._CAMEL_BOUNDARY.sub("_", raw).split("_")
                if len(part) >= 2
            ]
            tokens.extend(subwords)
        return tokens

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self._dimension
        tokens = self._tokenize(text)
        if not tokens:
            vec[0] = 1.0
            return vec

        for idx, token in enumerate(tokens):
            digest = hashlib.sha256(token.encode("utf-8")).digest()
            bucket = int.from_bytes(digest[:4], "big") % self._dimension
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[bucket] += sign

            if idx + 1 < len(tokens):
                bigram = f"{token}:{tokens[idx + 1]}"
                b_digest = hashlib.sha256(bigram.encode("utf-8")).digest()
                b_bucket = int.from_bytes(b_digest[:4], "big") % self._dimension
                b_sign = 1.0 if (b_digest[4] & 1) == 0 else -1.0
                vec[b_bucket] += 0.5 * b_sign

        norm = math.sqrt(sum(val * val for val in vec))
        if norm == 0.0:
            vec[0] = 1.0
            return vec
        return [val / norm for val in vec]

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in texts]


@lru_cache(maxsize=8)
def _build_cached_provider(
    provider_name: str,
    model_name: str,
    dimension: int,
) -> EmbeddingProvider:
    if provider_name == "fastembed":
        return FastEmbedProvider(model_name=model_name, dimension=dimension)
    if provider_name == "sentence_transformers":
        return SentenceTransformerProvider(model_name=model_name, dimension=dimension)
    if provider_name == "hash_fallback":
        return HashFallbackEmbedder(model_name=model_name, dimension=dimension)
    raise ValueError(f"Unsupported embedding provider: {provider_name}")


def get_embedding_provider(settings: Settings | None = None) -> EmbeddingProvider:
    """Return configured EmbeddingProvider singleton based on environment settings."""
    cfg = settings or get_settings()
    return _build_cached_provider(
        provider_name=cfg.embedding_provider,
        model_name=cfg.embedding_model,
        dimension=cfg.embedding_dimension,
    )
