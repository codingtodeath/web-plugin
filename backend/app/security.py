import hmac
import json
import re
import secrets
from typing import Any

import keyring


SERVICE_NAME = "SuperWeb Agent"
API_KEY_ACCOUNT = "openai-api-key"
PAIRING_TOKEN_ACCOUNT = "local-pairing-token"
EXTENSION_ORIGINS_ACCOUNT = "paired-extension-origins"
PAIRING_HEADER = "X-SuperWeb-Pairing-Token"
EXTENSION_ORIGIN_PATTERN = re.compile(r"^chrome-extension://[a-p]{32}$")


class CredentialStorageError(RuntimeError):
    pass


def is_extension_origin(value: str) -> bool:
    return bool(EXTENSION_ORIGIN_PATTERN.fullmatch(str(value or "").strip()))


def mask_api_key(value: str | None) -> str:
    secret = str(value or "").strip()
    if not secret:
        return ""
    prefix = secret[:3] if len(secret) > 7 else ""
    return f"{prefix}****{secret[-4:]}"


class CredentialStore:
    def __init__(self, backend: Any = keyring) -> None:
        self.backend = backend
        self._pairing_code: str | None = None
        self._pairing_token: str | None = None
        self._api_key: str | None = None
        self._origins: set[str] | None = None

    def _get(self, account: str) -> str | None:
        try:
            return self.backend.get_password(SERVICE_NAME, account)
        except Exception as exc:
            raise CredentialStorageError(f"无法读取 Windows Credential Manager：{exc}") from exc

    def _set(self, account: str, value: str) -> None:
        try:
            self.backend.set_password(SERVICE_NAME, account, value)
        except Exception as exc:
            raise CredentialStorageError(f"无法写入 Windows Credential Manager：{exc}") from exc

    def initialize(self) -> str:
        self.get_pairing_token()
        self._pairing_code = secrets.token_urlsafe(9)
        return self._pairing_code

    def get_pairing_token(self) -> str:
        if self._pairing_token:
            return self._pairing_token
        stored = self._get(PAIRING_TOKEN_ACCOUNT)
        if not stored:
            stored = secrets.token_urlsafe(32)
            self._set(PAIRING_TOKEN_ACCOUNT, stored)
        self._pairing_token = stored
        return stored

    def verify_pairing_token(self, candidate: str | None) -> bool:
        token = self.get_pairing_token()
        return bool(candidate and hmac.compare_digest(token, str(candidate)))

    def get_api_key(self) -> str | None:
        if self._api_key:
            return self._api_key
        self._api_key = self._get(API_KEY_ACCOUNT) or None
        return self._api_key

    def require_api_key(self) -> str:
        value = self.get_api_key()
        if not value:
            raise CredentialStorageError("尚未在后端配置 API Key")
        return value

    def set_api_key(self, value: str) -> str:
        secret = str(value or "").strip()
        if not secret or len(secret) > 500:
            raise ValueError("API Key 长度必须在 1 到 500 个字符之间")
        self._set(API_KEY_ACCOUNT, secret)
        self._api_key = secret
        return mask_api_key(secret)

    def get_allowed_origins(self) -> set[str]:
        if self._origins is not None:
            return set(self._origins)
        stored = self._get(EXTENSION_ORIGINS_ACCOUNT)
        try:
            values = json.loads(stored) if stored else []
        except json.JSONDecodeError:
            values = []
        self._origins = {str(value) for value in values if is_extension_origin(str(value))}
        return set(self._origins)

    def is_origin_allowed(self, origin: str | None) -> bool:
        return bool(origin and origin in self.get_allowed_origins())

    def pair(self, code: str, origin: str) -> str:
        if not is_extension_origin(origin):
            raise ValueError("配对请求不是有效的 Chrome 扩展来源")
        if not self._pairing_code or not hmac.compare_digest(self._pairing_code, str(code or "").strip()):
            raise ValueError("配对码无效或已经使用，请重启后端获取新配对码")
        origins = self.get_allowed_origins()
        origins.add(origin)
        self._set(EXTENSION_ORIGINS_ACCOUNT, json.dumps(sorted(origins), ensure_ascii=True))
        self._origins = origins
        self._pairing_code = None
        return self.get_pairing_token()

    def status(self) -> dict[str, Any]:
        api_key = self.get_api_key()
        return {
            "api_key_configured": bool(api_key),
            "api_key_mask": mask_api_key(api_key),
        }


credential_store = CredentialStore()
