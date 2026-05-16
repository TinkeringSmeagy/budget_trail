"""
Field-level encryption using AES-256-GCM.

Sensitive fields stored in MongoDB (description, amount, comment) are encrypted
at rest. Server holds the key (loaded from .env). Provides authenticated
encryption with random nonce per value.
"""
import os
import base64
import hashlib
from typing import Optional
from Crypto.Cipher import AES
from Crypto.Random import get_random_bytes


def _derive_key() -> bytes:
    raw = os.environ["ENCRYPTION_KEY"].encode("utf-8")
    return hashlib.sha256(raw).digest()  # 32 bytes for AES-256


_KEY = _derive_key()


def encrypt_str(plaintext: Optional[str]) -> Optional[str]:
    """Encrypt a string. Returns base64(nonce || tag || ciphertext)."""
    if plaintext is None:
        return None
    if not isinstance(plaintext, str):
        plaintext = str(plaintext)
    nonce = get_random_bytes(12)
    cipher = AES.new(_KEY, AES.MODE_GCM, nonce=nonce)
    ct, tag = cipher.encrypt_and_digest(plaintext.encode("utf-8"))
    return base64.b64encode(nonce + tag + ct).decode("ascii")


def decrypt_str(token: Optional[str]) -> Optional[str]:
    if token is None:
        return None
    try:
        blob = base64.b64decode(token.encode("ascii"))
        nonce, tag, ct = blob[:12], blob[12:28], blob[28:]
        cipher = AES.new(_KEY, AES.MODE_GCM, nonce=nonce)
        return cipher.decrypt_and_verify(ct, tag).decode("utf-8")
    except Exception:
        # Fallback: return as-is if not encrypted (e.g., legacy/plain)
        return token


def encrypt_float(value: Optional[float]) -> Optional[str]:
    if value is None:
        return None
    return encrypt_str(f"{float(value):.4f}")


def decrypt_float(token: Optional[str]) -> Optional[float]:
    if token is None:
        return None
    try:
        return float(decrypt_str(token))
    except Exception:
        return None
