"""Customisable model-provider abstraction for Agent Arena (Week 2).

The provider, model and key are chosen entirely by environment, so
switching providers is a settings change, never a code change:

    ARENA_PROVIDER   openai | anthropic | gemini   (default: openai)
    ARENA_MODEL      model name for that provider  (default: cheap model)
    OPENAI_API_KEY / ANTHROPIC_API_KEY / GOOGLE_API_KEY
                     the key for the chosen provider (a GitHub Actions
                     secret in CI; never committed, never in chat)

Defaults favour small/cheap models: a match is a handful of short calls
and every run enforces a hard token/cost cap in graph.py.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

PROVIDERS = ("openai", "anthropic", "gemini")

DEFAULT_MODELS = {
    "openai": "gpt-4o-mini",
    "anthropic": "claude-haiku-4-5",
    "gemini": "gemini-3.5-flash-lite",
}

KEY_ENV = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "gemini": "GOOGLE_API_KEY",
}

# Rough USD per 1M tokens (input, output) for the default models, used
# only to estimate/display cost and enforce the budget cap. Override with
# ARENA_PRICE_INPUT_PER_M / ARENA_PRICE_OUTPUT_PER_M when switching model.
DEFAULT_PRICES = {
    "openai": (0.15, 0.60),
    "anthropic": (1.00, 5.00),
    "gemini": (0.30, 2.50),
}


@dataclass(frozen=True)
class ProviderConfig:
    provider: str
    model: str
    api_key: str
    price_input_per_m: float
    price_output_per_m: float

    @property
    def key_env_name(self) -> str:
        return KEY_ENV[self.provider]


def load_config(env: dict[str, str] | None = None) -> ProviderConfig:
    """Resolve provider/model/key from the environment.

    Raises ValueError with an actionable message (naming the exact secret
    to set) when the provider is unknown or its key is missing. The key
    value itself is never included in any message.
    """
    env = os.environ if env is None else env
    provider = (env.get("ARENA_PROVIDER") or "openai").strip().lower()
    if provider in ("google", "google-gemini"):
        provider = "gemini"
    if provider == "claude":
        provider = "anthropic"
    if provider not in PROVIDERS:
        raise ValueError(
            f"Unknown ARENA_PROVIDER {provider!r}. "
            f"Choose one of: {', '.join(PROVIDERS)}."
        )
    model = (env.get("ARENA_MODEL") or "").strip() or DEFAULT_MODELS[provider]
    key_name = KEY_ENV[provider]
    api_key = (env.get(key_name) or "").strip()
    if not api_key:
        raise ValueError(
            f"Missing {key_name}. Add it as a GitHub Actions secret "
            f"(repo Settings -> Secrets and variables -> Actions) named "
            f"{key_name}, or switch ARENA_PROVIDER to a provider whose "
            f"key you have set. Never commit the key or paste it in chat."
        )
    default_in, default_out = DEFAULT_PRICES[provider]
    price_in = float(env.get("ARENA_PRICE_INPUT_PER_M") or default_in)
    price_out = float(env.get("ARENA_PRICE_OUTPUT_PER_M") or default_out)
    return ProviderConfig(provider, model, api_key, price_in, price_out)


def build_chat_model(config: ProviderConfig, max_tokens: int = 2048):
    """Build the LangChain chat model for the configured provider.

    Imports are lazy so tests (and the other providers) never need a
    provider package or key they are not using.
    """
    if config.provider == "openai":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=config.model,
            api_key=config.api_key,
            temperature=0,
            max_tokens=max_tokens,
            timeout=120,
            max_retries=1,
        )
    if config.provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        return ChatAnthropic(
            model=config.model,
            api_key=config.api_key,
            temperature=0,
            max_tokens=max_tokens,
            timeout=120,
            max_retries=1,
        )
    if config.provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=config.model,
            google_api_key=config.api_key,
            # No temperature: Gemini 3.x deprecates sampling params
            # (ignored now, an error in future generations), and
            # LangChain defaults Gemini 3+ to its recommended 1.0.
            max_output_tokens=max_tokens,
            timeout=120,
            max_retries=1,
        )
    raise ValueError(f"Unknown provider {config.provider!r}")  # unreachable


def estimate_cost_usd(config: ProviderConfig, input_tokens: int, output_tokens: int) -> float:
    return round(
        input_tokens / 1_000_000 * config.price_input_per_m
        + output_tokens / 1_000_000 * config.price_output_per_m,
        6,
    )
