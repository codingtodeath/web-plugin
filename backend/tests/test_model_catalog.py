import asyncio

import httpx
import pytest

from app import main as main_module
from app.llm import extract_model_ids


def test_extract_model_ids_deduplicates_and_sorts_standard_response() -> None:
    assert extract_model_ids({
        "object": "list",
        "data": [
            {"id": "gpt-4.1"},
            {"id": "gpt-4o-mini"},
            {"id": "gpt-4.1"},
            {"missing": "ignored"},
        ],
    }) == ["gpt-4.1", "gpt-4o-mini"]


def test_extract_model_ids_rejects_nonstandard_response() -> None:
    with pytest.raises(ValueError, match="Models"):
        extract_model_ids({"models": ["not-openai-format"]})


def test_model_catalog_endpoint_uses_backend_credential(monkeypatch) -> None:
    monkeypatch.setattr(
        main_module.credential_store,
        "verify_pairing_token",
        lambda candidate: candidate == "paired-token",
    )
    monkeypatch.setattr(main_module.credential_store, "require_api_key", lambda: "backend-secret")
    captured: dict[str, str] = {}

    async def fake_fetch(base_url: str, api_key: str) -> list[str]:
        captured.update(base_url=base_url, api_key=api_key)
        return ["model-a", "model-b"]

    monkeypatch.setattr(main_module, "fetch_available_models", fake_fetch)

    async def request_models():
        transport = httpx.ASGITransport(app=main_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post(
                "/api/models",
                headers={"X-SuperWeb-Pairing-Token": "paired-token"},
                json={"base_url": "https://api.example.com/v1"},
            )

    response = asyncio.run(request_models())
    assert response.status_code == 200
    assert response.json() == {"models": ["model-a", "model-b"]}
    assert captured == {
        "base_url": "https://api.example.com/v1",
        "api_key": "backend-secret",
    }
