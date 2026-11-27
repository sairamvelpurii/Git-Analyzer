"""Swappable LLM Provider Abstraction (Ollama primary, Groq optional, Mock for tests).

Every model inference call in Git-Analyzer goes through `LLMProvider` so local
Ollama, hosted Groq, or deterministic offline test doubles behave identically.
"""

from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator

import httpx

from app.core.config import Settings, get_settings


class LLMProviderError(RuntimeError):
    """Raised when an upstream LLM provider is unreachable or returns an error."""


class LLMProvider(ABC):
    """Unified async text generation interface for RAG Q&A and PR reviews."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Identifier of the active backend provider (e.g. 'ollama', 'groq', 'mock')."""

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Exact model tag executed by the provider."""

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> str:
        """Generate a complete response string."""

    @abstractmethod
    async def stream(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> AsyncIterator[str]:
        """Yield incremental text chunks as the model generates them."""


class OllamaProvider(LLMProvider):
    """Local-first free LLM inference via Ollama REST API (`/api/chat`)."""

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:11434",
        model: str = "qwen2.5-coder:7b",
        timeout_seconds: float = 90.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout_seconds

    @property
    def provider_name(self) -> str:
        return "ollama"

    @property
    def model_name(self) -> str:
        return self._model

    async def generate(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> str:
        payload = {
            "model": self._model,
            "stream": False,
            "options": {"temperature": temperature, "num_predict": max_tokens},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                response = await client.post(f"{self._base_url}/api/chat", json=payload)
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"Cannot reach Ollama at {self._base_url}. Make sure Ollama is running locally ({exc})."
            ) from exc

        if response.status_code >= 400:
            raise LLMProviderError(
                f"Ollama returned HTTP {response.status_code} for model '{self._model}': {response.text[:300]}"
            )

        data = response.json()
        return str(data.get("message", {}).get("content", "")).strip()

    async def stream(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> AsyncIterator[str]:
        payload = {
            "model": self._model,
            "stream": True,
            "options": {"temperature": temperature, "num_predict": max_tokens},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                async with client.stream(
                    "POST", f"{self._base_url}/api/chat", json=payload
                ) as response:
                    if response.status_code >= 400:
                        body = await response.aread()
                        raise LLMProviderError(
                            f"Ollama stream error ({response.status_code}): {body.decode('utf-8', 'ignore')[:250]}"
                        )
                    async for line in response.aiter_lines():
                        if not line:
                            continue
                        chunk = json.loads(line)
                        token = chunk.get("message", {}).get("content", "")
                        if token:
                            yield token
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"Ollama streaming failed at {self._base_url}: {exc}"
            ) from exc


class _OpenAICompatibleProvider(LLMProvider):
    """Shared base implementation for OpenAI-compatible chat completion APIs (Groq, OpenRouter)."""

    def __init__(
        self,
        provider_slug: str,
        api_url: str,
        api_key: str,
        missing_key_env: str,
        model: str,
        timeout_seconds: float = 60.0,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self._provider_slug = provider_slug
        self._api_url = api_url
        self._api_key = api_key
        self._missing_key_env = missing_key_env
        self._model = model
        self._timeout = timeout_seconds
        self._extra_headers = extra_headers or {}

    @property
    def provider_name(self) -> str:
        return self._provider_slug

    @property
    def model_name(self) -> str:
        return self._model

    def _build_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
            **self._extra_headers,
        }

    async def generate(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> str:
        if not self._api_key:
            raise LLMProviderError(
                f"{self._missing_key_env} is not configured in ai-service/.env."
            )

        payload = {
            "model": self._model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                response = await client.post(
                    self._api_url,
                    json=payload,
                    headers=self._build_headers(),
                )
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"{self._provider_slug} API request failed: {exc}"
            ) from exc

        if response.status_code >= 400:
            raise LLMProviderError(
                f"{self._provider_slug} returned HTTP {response.status_code}: {response.text[:300]}"
            )

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            return ""
        message = choices[0].get("message") or {}
        content = message.get("content")
        return str(content if content is not None else "").strip()

    async def stream(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> AsyncIterator[str]:
        if not self._api_key:
            raise LLMProviderError(
                f"{self._missing_key_env} is not configured in ai-service/.env."
            )

        payload = {
            "model": self._model,
            "stream": True,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                async with client.stream(
                    "POST",
                    self._api_url,
                    json=payload,
                    headers=self._build_headers(),
                ) as response:
                    if response.status_code >= 400:
                        body = await response.aread()
                        raise LLMProviderError(
                            f"{self._provider_slug} stream returned HTTP {response.status_code}: {body.decode('utf-8', 'ignore')[:250]}"
                        )
                    async for raw_line in response.aiter_lines():
                        line = raw_line.strip()
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line.removeprefix("data:").strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            event = json.loads(data_str)
                        except json.JSONDecodeError:
                            continue
                        choices = event.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        token = delta.get("content") or ""
                        if token:
                            yield str(token)
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                f"{self._provider_slug} streaming failed: {exc}"
            ) from exc


class GroqProvider(_OpenAICompatibleProvider):
    """Optional free-tier hosted inference via Groq OpenAI-compatible endpoint."""

    API_URL = "https://api.groq.com/openai/v1/chat/completions"

    def __init__(
        self,
        api_key: str,
        model: str = "llama-3.1-8b-instant",
        timeout_seconds: float = 60.0,
    ) -> None:
        super().__init__(
            provider_slug="groq",
            api_url=self.API_URL,
            api_key=api_key,
            missing_key_env="GROQ_API_KEY",
            model=model,
            timeout_seconds=timeout_seconds,
        )


class OpenRouterProvider(_OpenAICompatibleProvider):
    """Hosted free/paid inference gateway via OpenRouter (`/api/v1/chat/completions`)."""

    def __init__(
        self,
        api_key: str,
        model: str = "openrouter/free",
        base_url: str = "https://openrouter.ai/api/v1",
        app_url: str = "http://localhost:5173",
        app_name: str = "Git-Analyzer",
        timeout_seconds: float = 90.0,
    ) -> None:
        endpoint = f"{base_url.rstrip('/')}/chat/completions"
        super().__init__(
            provider_slug="openrouter",
            api_url=endpoint,
            api_key=api_key,
            missing_key_env="OPENROUTER_API_KEY",
            model=model,
            timeout_seconds=timeout_seconds,
            extra_headers={
                "HTTP-Referer": app_url,
                "X-Title": app_name,
            },
        )


class MockLLMProvider(LLMProvider):
    """Deterministic offline test double used in pytest without Ollama or Groq."""

    def __init__(self, model: str = "mock-coder-1.0", canned_response: str | None = None) -> None:
        self._model = model
        self._canned_response = canned_response

    @property
    def provider_name(self) -> str:
        return "mock"

    @property
    def model_name(self) -> str:
        return self._model

    async def generate(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> str:
        if self._canned_response is not None:
            return self._canned_response

        # Check if PR JSON review was requested
        if "<untrusted_pr_diff>" in prompt:
            file_match = re.search(r'<changed_file path="([^"]+)"', prompt)
            first_file = file_match.group(1) if file_match else "unknown.py"
            return json.dumps(
                {
                    "summary": f"Automated review inspected changes in `{first_file}`.",
                    "overall_risk": "low",
                    "findings": [
                        {
                            "severity": "low",
                            "category": "maintainability",
                            "file": first_file,
                            "line": 1,
                            "title": "Verify edge-case test coverage for modified behavior",
                            "description": f"Changes in `{first_file}` look structurally consistent based on the diff.",
                            "suggestion": "Ensure unit tests exercise boundary inputs for this change.",
                            "confidence": 0.78,
                        }
                    ],
                }
            )

        chunk_matches = re.findall(
            r'<code_chunk file="([^"]+)" lines="(\d+)-(\d+)"', prompt
        )
        if not chunk_matches:
            return (
                "I don't have enough context from the indexed repository files to answer "
                "that completely. Please verify the repository has been indexed."
            )

        refs = ", ".join(f"`{path}` (lines {start}-{end})" for path, start, end in chunk_matches[:3])
        return f"Based on the indexed repository context in {refs}, the relevant logic is implemented across those cited sections."

    async def stream(
        self,
        prompt: str,
        system_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 1600,
    ) -> AsyncIterator[str]:
        full = await self.generate(prompt, system_prompt, temperature, max_tokens)
        for part in full.split(" "):
            yield f"{part} "


def get_llm_provider(
    settings: Settings | None = None,
    provider_override: str | None = None,
    model_override: str | None = None,
) -> LLMProvider:
    """Instantiate configured LLM provider with optional per-user request overrides."""
    cfg = settings or get_settings()
    provider = (provider_override or cfg.llm_provider).lower()
    model = model_override or cfg.llm_model

    if provider == "ollama":
        return OllamaProvider(
            base_url=cfg.ollama_base_url,
            model=model,
            timeout_seconds=cfg.llm_timeout_seconds,
        )
    if provider == "groq":
        return GroqProvider(
            api_key=cfg.groq_api_key,
            model=model_override
            or (cfg.llm_model if cfg.llm_provider == "groq" else "llama-3.1-8b-instant"),
            timeout_seconds=cfg.llm_timeout_seconds,
        )
    if provider == "openrouter":
        return OpenRouterProvider(
            api_key=cfg.openrouter_api_key,
            model=model_override
            or (cfg.llm_model if cfg.llm_provider == "openrouter" else "openrouter/free"),
            base_url=cfg.openrouter_base_url,
            app_url=cfg.openrouter_app_url,
            app_name=cfg.openrouter_app_name,
            timeout_seconds=cfg.llm_timeout_seconds,
        )
    if provider == "mock":
        return MockLLMProvider(model=model_override or "mock-coder-1.0")

    raise LLMProviderError(f"Unsupported LLM provider: {provider}")
