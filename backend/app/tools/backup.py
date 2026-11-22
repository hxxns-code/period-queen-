"""Encrypted database backups.

  python -m app.tools.backup backup            pg_dump -> encrypted file in ./backups (needs pg_dump on PATH, BACKUP_KEY set)
  python -m app.tools.backup restore FILE OUT  decrypt FILE to OUT (a pg_dump custom-format file); then run pg_restore yourself

The encryption (Fernet with BACKUP_KEY) is tested. The pg_dump step is NOT tested in this repo's CI (no PostgreSQL there).
Keep BACKUP_KEY and NOTES_ENCRYPTION_KEY somewhere other than the backup location (e.g. a password manager)."""
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

from cryptography.fernet import Fernet

from app.core.config import get_settings


def _fernet() -> Fernet:
    key = get_settings().backup_key
    if not key:
        raise SystemExit("BACKUP_KEY is not set")
    return Fernet(key.encode())


def encrypt_bytes(data: bytes) -> bytes:
    return _fernet().encrypt(data)


def decrypt_bytes(data: bytes) -> bytes:
    return _fernet().decrypt(data)


def backup(out_dir: Path = Path("backups")) -> Path:
    u = urlparse(get_settings().database_url.replace("+psycopg", ""))
    env = {**os.environ, "PGPASSWORD": unquote(u.password or "")}
    out_dir.mkdir(exist_ok=True)
    raw = subprocess.run(["pg_dump", "-Fc", "-h", u.hostname or "localhost", "-p", str(u.port or 5432),
                          "-U", unquote(u.username or ""), (u.path or "/").lstrip("/")],
                         env=env, check=True, capture_output=True).stdout
    dest = out_dir / f"periodqueen-{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.dump.enc"
    dest.write_bytes(encrypt_bytes(raw))
    return dest


def restore(src: Path, dst: Path) -> None:
    dst.write_bytes(decrypt_bytes(src.read_bytes()))


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "backup":
        print("wrote", backup())
    elif len(sys.argv) == 4 and sys.argv[1] == "restore":
        restore(Path(sys.argv[2]), Path(sys.argv[3])); print("decrypted to", sys.argv[3])
    else:
        raise SystemExit(__doc__)
