import asyncio

import httpx
import pytest
from pydantic import ValidationError

from app import main as main_module
from app.models import AgentRequest, LLMConfig
from app.security import CredentialStore, is_extension_origin, mask_api_key


EXTENSION_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"


class FakeKeyring:
    def __init__(self) -> None:
        self.values: dict[tuple[str, str], str] = {}

    def get_password(self, service: str, account: str) -> str | None:
        return self.values.get((service, account))

    def set_password(self, service: str, account: str, value: str) -> None:
        self.values[(service, account)] = value


def test_credential_store_pairs_once_and_keeps_secrets_in_keyring() -> None:
    backend = FakeKeyring()
    store = CredentialStore(backend)
    code = store.initialize()

    token = store.pair(code, EXTENSION_ORIGIN)
    assert len(token) >= 32
    assert store.verify_pairing_token(token)
    assert store.is_origin_allowed(EXTENSION_ORIGIN)
    with pytest.raises(ValueError, match="已经使用"):
        store.pair(code, EXTENSION_ORIGIN)

    assert store.set_api_key("sk-example-secret-93F2") == "sk-****93F2"
    assert store.status() == {
        "api_key_configured": True,
        "api_key_mask": "sk-****93F2",
    }
    assert all("sk-example-secret-93F2" not in value for value in [token, code])


def test_extension_origins_are_exact_and_api_key_is_not_in_llm_payload() -> None:
    assert is_extension_origin(EXTENSION_ORIGIN)
    assert not is_extension_origin("https://example.com")
    assert not is_extension_origin("chrome-extension://abcdefghijklmnopabcdefghijklmnop.evil")
    assert mask_api_key("secret") == "****cret"

    with pytest.raises(ValidationError):
        LLMConfig.model_validate({
            "base_url": "https://api.openai.com/v1",
            "model": "test-model",
            "api_key": "must-not-transit",
        })

    request = AgentRequest(
        user_request="test",
        page={"url": "https://example.com", "nodes": []},
        llm={"base_url": "https://api.openai.com/v1", "model": "test-model"},
    )
    request._api_key = "private-secret"
    serialized = request.model_dump_json()
    assert "private-secret" not in serialized
    assert "api_key" not in serialized


def test_api_requires_token_and_exact_paired_origin(monkeypatch) -> None:
    monkeypatch.setattr(
        main_module.credential_store,
        "verify_pairing_token",
        lambda candidate: candidate == "paired-token",
    )
    monkeypatch.setattr(
        main_module.credential_store,
        "is_origin_allowed",
        lambda origin: origin == EXTENSION_ORIGIN,
    )
    monkeypatch.setattr(
        main_module.credential_store,
        "status",
        lambda: {"api_key_configured": True, "api_key_mask": "sk-****93F2"},
    )

    async def requests():
        transport = httpx.ASGITransport(app=main_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            unauthorized = await client.get("/api/security/status")
            wrong_origin = await client.get(
                "/api/security/status",
                headers={
                    "Origin": "chrome-extension://pppppppppppppppppppppppppppppppp",
                    "X-SuperWeb-Pairing-Token": "paired-token",
                },
            )
            authorized = await client.get(
                "/api/security/status",
                headers={
                    "Origin": EXTENSION_ORIGIN,
                    "X-SuperWeb-Pairing-Token": "paired-token",
                },
            )
            preflight = await client.options(
                "/api/security/status",
                headers={"Origin": EXTENSION_ORIGIN},
            )
            return unauthorized, wrong_origin, authorized, preflight

    unauthorized, wrong_origin, authorized, preflight = asyncio.run(requests())
    assert unauthorized.status_code == 401
    assert wrong_origin.status_code == 403
    assert authorized.status_code == 200
    assert authorized.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == EXTENSION_ORIGIN


def test_pairing_endpoint_accepts_one_time_code_only_from_extension_origin(monkeypatch) -> None:
    monkeypatch.setattr(
        main_module.credential_store,
        "pair",
        lambda code, origin: "x" * 43 if code == "one-time-code" and origin == EXTENSION_ORIGIN else "",
    )
    monkeypatch.setattr(
        main_module.credential_store,
        "status",
        lambda: {"api_key_configured": False, "api_key_mask": ""},
    )

    async def pair():
        transport = httpx.ASGITransport(app=main_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post(
                "/api/security/pair",
                headers={"Origin": EXTENSION_ORIGIN},
                json={"code": "one-time-code", "extension_origin": EXTENSION_ORIGIN},
            )

    response = asyncio.run(pair())
    assert response.status_code == 200
    assert response.json() == {
        "pairing_token": "x" * 43,
        "api_key_configured": False,
        "api_key_mask": "",
    }
    assert response.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
