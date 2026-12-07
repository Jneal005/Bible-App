"""One tiny interface over any AI provider: llm.complete(system, messages) -> text.

Free options all speak the same "OpenAI-compatible" protocol, so one class covers them:
  Ollama (local)  LLM_PROVIDER=ollama   LLM_MODEL=llama3.1:8b      (simplest)
                  or via the OpenAI-compatible route: LLM_BASE_URL=http://localhost:11434/v1
  Groq (hosted)   LLM_BASE_URL=https://api.groq.com/openai/v1   LLM_API_KEY=...  LLM_MODEL=openai/gpt-oss-120b
                  (Groq retired its Llama 3.x models in Aug 2026; model names change, so check console.groq.com/docs/models)
  OpenRouter      LLM_BASE_URL=https://openrouter.ai/api/v1      LLM_API_KEY=...  LLM_MODEL=<a model ending in :free>
  Gemini          LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/  LLM_API_KEY=...  LLM_MODEL=<a Gemini Flash model>
Anthropic works too: just set ANTHROPIC_API_KEY (and optionally LLM_MODEL).
"""
import logging
import os

log = logging.getLogger("scripture")


def log_failure(e: Exception) -> None:
    """The app falls back to plain verse search when the AI fails; this shows WHY in the console."""
    log.warning("AI call failed (%s): %s", type(e).__name__, e)


class OpenAICompatLLM:
    def __init__(self, base_url: str, api_key: str, model: str):
        from openai import OpenAI
        self.client, self.model = OpenAI(base_url=base_url, api_key=api_key or "none"), model

    def complete(self, system: str, messages: list[dict], max_tokens: int = 900) -> str:
        kwargs = dict(model=self.model, messages=[{"role": "system", "content": system}, *messages])
        extra = {}
        if self.model.startswith("openai/gpt-oss"):
            # These reasoning models "think" before answering, and thinking counts toward max_tokens.
            # Keep the thinking short and leave room so the answer itself is never cut off.
            extra = {"extra_body": {"reasoning_effort": "low"}}
            max_tokens += 600
        try:
            r = self.client.chat.completions.create(max_tokens=max_tokens, **kwargs, **extra)
        except Exception:
            if not extra:
                raise
            r = self.client.chat.completions.create(max_tokens=max_tokens, **kwargs)   # provider rejected the extra setting
        return r.choices[0].message.content or ""


class OllamaLLM:
    """Ollama's own Python library: the simplest way to use a model running on your computer."""
    def __init__(self, model: str):
        self.model = model

    def complete(self, system: str, messages: list[dict], max_tokens: int = 900) -> str:
        from ollama import chat
        r = chat(model=self.model, messages=[{"role": "system", "content": system}, *messages],
                 options={"num_predict": max_tokens})
        return r.message.content or ""


class AnthropicLLM:
    def __init__(self, model: str):
        import anthropic
        self.client, self.model = anthropic.Anthropic(), model

    def complete(self, system: str, messages: list[dict], max_tokens: int = 900) -> str:
        r = self.client.messages.create(model=self.model, max_tokens=max_tokens, system=system, messages=messages)
        return "".join(b.text for b in r.content if b.type == "text")


def get_llm():
    """Pick a provider from environment variables; None means 'search only, no AI'."""
    if os.environ.get("LLM_PROVIDER") == "ollama":
        return OllamaLLM(os.environ.get("LLM_MODEL", "llama3.1:8b"))
    if os.environ.get("LLM_BASE_URL"):
        return OpenAICompatLLM(os.environ["LLM_BASE_URL"], os.environ.get("LLM_API_KEY", ""),
                               os.environ.get("LLM_MODEL", "openai/gpt-oss-120b"))
    if os.environ.get("ANTHROPIC_API_KEY"):
        return AnthropicLLM(os.environ.get("LLM_MODEL", "claude-sonnet-5-5"))
    return None
