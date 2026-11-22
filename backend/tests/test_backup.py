import pytest
from cryptography.fernet import InvalidToken

from app.tools import backup


def test_backup_encryption_roundtrip_and_ciphertext_differs():
    data = b"synthetic dump bytes " * 100
    enc = backup.encrypt_bytes(data)
    assert enc != data and b"synthetic" not in enc and backup.decrypt_bytes(enc) == data


def test_tampered_backup_rejected():
    enc = bytearray(backup.encrypt_bytes(b"abc"))
    enc[-5] ^= 1
    with pytest.raises(InvalidToken):
        backup.decrypt_bytes(bytes(enc))
