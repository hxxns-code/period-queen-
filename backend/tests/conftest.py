import os
import tempfile

os.environ["SECRET_KEY"] = "x" * 48
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.mkdtemp(), "t.db")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.cli import create_user
from app.core import ratelimit
from app.database.session import Base, get_engine
from app.main import create_app

PW = "correct horse battery"


@pytest.fixture()
def client():
    eng = get_engine()
    Base.metadata.drop_all(eng); Base.metadata.create_all(eng)
    ratelimit.reset()
    with Session(eng) as db:
        create_user(db, "eman@example.com", PW, "Eman")
    c = TestClient(create_app())
    return c


@pytest.fixture()
def authed(client):
    r = client.post("/api/auth/login", json={"email": "eman@example.com", "password": PW})
    assert r.status_code == 200
    client.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return client
