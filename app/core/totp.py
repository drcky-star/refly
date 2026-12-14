"""Bağımlılıksız TOTP (RFC 6238) — opt-in iki aşamalı doğrulama için.

Google Authenticator / Authy / 1Password ile uyumlu (SHA1, 6 hane, 30 sn).
Yeni paket gerektirmez (yalnız standart kütüphane).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def new_secret() -> str:
    """Yeni base32 TOTP gizli anahtarı (padding'siz)."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _hotp(secret_b32: str, counter: int, digits: int = 6) -> str:
    key = base64.b32decode(secret_b32 + "=" * (-len(secret_b32) % 8), casefold=True)
    h = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    off = h[-1] & 0x0F
    code = (struct.unpack(">I", h[off:off + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code).zfill(digits)


def verify(secret_b32: str, code: str, window: int = 1, step: int = 30) -> bool:
    """Kodu ±window pencereyle doğrular (saat kaymasına tolerans). Sabit-zamanlı karşılaştırma."""
    code = (code or "").strip().replace(" ", "")
    if not (secret_b32 and code.isdigit() and len(code) == 6):
        return False
    now = int(time.time()) // step
    return any(hmac.compare_digest(_hotp(secret_b32, now + d), code)
               for d in range(-window, window + 1))


def provisioning_uri(secret_b32: str, email: str, issuer: str = "Refly") -> str:
    """Authenticator uygulamasına eklemek için otpauth:// URI'si."""
    label = quote(f"{issuer}:{email}")
    return f"otpauth://totp/{label}?secret={secret_b32}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def new_recovery_codes(n: int = 8) -> list[str]:
    """Tek kullanımlık kurtarma kodları (authenticator kaybında kilitlenmeyi önler)."""
    return ["-".join(secrets.token_hex(2).upper() for _ in range(2)) for _ in range(n)]
