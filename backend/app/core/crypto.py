"""Field-level encryption for free-text health fields (notes, symptoms, conditions, product notes).

HONEST SECURITY MODEL: values are encrypted with Fernet (AES-128-CBC + HMAC) using NOTES_ENCRYPTION_KEY from the
environment. This protects against a leaked database dump or backup (the key is not in the database). It does NOT
protect against someone who compromises the running server, because the app holds the key in memory to decrypt.
Trade-offs: encrypted fields cannot be searched or filtered in SQL; losing the key means losing those fields;
key rotation needs a re-encryption job (not built). Without a key (development only) values are stored in plaintext.
"""
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from app.core.config import get_settings

PREFIX = "enc:v1:"


class EncryptionError(RuntimeError):
    pass


def _fernet() -> Fernet | None:
    key = get_settings().notes_encryption_key
    return Fernet(key.encode()) if key else None


def encrypt(value: str | None) -> str | None:
    if value is None or value == "":
        return value
    f = _fernet()
    return PREFIX + f.encrypt(value.encode()).decode() if f else value


def decrypt(value: str | None) -> str | None:
    if value is None or not value.startswith(PREFIX):
        return value  # plaintext legacy / dev value
    f = _fernet()
    if not f:
        raise EncryptionError("encrypted data found but NOTES_ENCRYPTION_KEY is not set")
    try:
        return f.decrypt(value[len(PREFIX):].encode()).decode()
    except InvalidToken as e:
        raise EncryptionError("encrypted data could not be decrypted with the configured key") from e


class EncryptedText(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return encrypt(value)

    def process_result_value(self, value, dialect):
        return decrypt(value)
