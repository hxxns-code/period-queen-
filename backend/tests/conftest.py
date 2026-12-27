
import os
import tempfile

from cryptography.fernet import Fernet

# Isolate automated tests from the developer's real .env configuration.
os.environ["SECRET_KEY"] = "x" * 48
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.mkdtemp(), "t.db")
os.environ["NOTES_ENCRYPTION_KEY"] = Fernet.generate_key().decode()
os.environ["BACKUP_KEY"] = Fernet.generate_key().decode()

# Tests should start with the AI companion unconfigured.
os.environ["AI_PROVIDER"] = ""
os.environ["AI_API_KEY"] = ""
os.environ["AI_MODEL"] = ""
os.environ["AI_BASE_URL"] = ""

# ...and with server push unconfigured (a developer .env may hold real VAPID keys).
os.environ["VAPID_PRIVATE_KEY"] = ""
os.environ["VAPID_PUBLIC_KEY"] = ""
os.environ["VAPID_SUBJECT"] = ""
os.environ["INPROCESS_REMINDER_WORKER"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.cli import create_user
from app.core import clock
from app.database.session import Base, get_engine
from app.main import create_app

EMAIL, PW = "synthetic@example.com", "correct horse battery"


@pytest.fixture(autouse=True)
def _real_clock():
    clock.set_override(None)
    yield
    clock.set_override(None)


@pytest.fixture()
def db():
    eng = get_engine()
    Base.metadata.drop_all(eng)
    Base.metadata.create_all(eng)
    with Session(eng) as s:
        create_user(s, EMAIL, PW, "Synthetic")
    s = Session(eng)
    yield s
    s.close()


def new_client(ip: str = "10.0.0.1") -> TestClient:
    return TestClient(create_app(), client=(ip, 50000))


def login(c: TestClient, password: str = PW):
    r = c.post("/api/auth/login", json={"email": EMAIL, "password": password})
    if r.status_code == 200:
        c.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return r


@pytest.fixture()
def client(db):
    return new_client()


@pytest.fixture()
def authed(client):
    assert login(client).status_code == 200
    assert client.post(
        "/api/consent",
        json={"purpose": "health_data_processing", "granted": True},
    ).status_code == 200
    return client
