from functools import lru_cache
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized configuration for the Python FastAPI AI service.

    Reads environment variables and `.env` automatically using Pydantic v2.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_port: int = 8000
    log_level: str = "info"
    ai_internal_secret: str = ""

    # Qdrant Vector Database
    qdrant_url: str = "http://127.0.0.1:6333"
    qdrant_api_key: str = ""
    qdrant_collection_name: str = "code_embeddings"

    # Embedding Provider
    embedding_provider: Literal["fastembed", "sentence_transformers", "hash_fallback"] = "fastembed"
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    embedding_dimension: int = 384

    # LLM Provider Abstraction
    llm_provider: Literal["ollama", "groq", "openrouter", "mock"] = "ollama"
    llm_model: str = "qwen2.5-coder:7b"
    ollama_base_url: str = "http://127.0.0.1:11434"
    groq_api_key: str = ""
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_app_url: str = "http://localhost:5173"
    openrouter_app_name: str = "Git-Analyzer"
    llm_timeout_seconds: float = 90.0


@lru_cache
def get_settings() -> Settings:
    """Returns cached Settings instance so `.env` is parsed once per process."""
    return Settings()
