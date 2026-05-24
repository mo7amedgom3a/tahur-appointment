import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from core.security import get_password_hash
from models.user import User

@pytest.fixture(autouse=True)
async def seed_test_user(db_session: AsyncSession) -> None:
    """Pre-seeds test-specific accounts inside SQLite in-memory tables."""
    hashed_pw = get_password_hash("123456")
    patient = User(
        name="أحمد منصور",
        email="patient_test@tahur.com",
        password=hashed_pw,
        role="PATIENT"
    )
    db_session.add(patient)
    await db_session.commit()

@pytest.mark.asyncio
async def test_login_success(client: AsyncClient) -> None:
    """Validates successful login credentials return Profile payloads and JWT credentials."""
    payload = {
        "email": "patient_test@tahur.com",
        "password": "123456"
    }
    response = await client.post("/auth/login", json=payload)
    
    assert response.status_code == 200
    data = response.json()
    assert "token" in data
    assert data["user"]["email"] == "patient_test@tahur.com"
    assert data["user"]["role"] == "PATIENT"

@pytest.mark.asyncio
async def test_login_invalid_credentials(client: AsyncClient) -> None:
    """Ensures incorrect passwords fail with standard 401 parameters."""
    payload = {
        "email": "patient_test@tahur.com",
        "password": "wrongpassword"
    }
    response = await client.post("/auth/login", json=payload)
    
    assert response.status_code == 401
    assert "detail" in response.json()

@pytest.mark.asyncio
async def test_auth_me(client: AsyncClient) -> None:
    """Tests session extraction over JWT bearer credentials."""
    # 1. Obtain token
    login_payload = {
        "email": "patient_test@tahur.com",
        "password": "123456"
    }
    login_response = await client.post("/auth/login", json=login_payload)
    token = login_response.json()["token"]

    # 2. Invoke /auth/me with bearer
    headers = {"Authorization": f"Bearer {token}"}
    me_response = await client.get("/auth/me", headers=headers)

    assert me_response.status_code == 200
    data = me_response.json()
    assert data["email"] == "patient_test@tahur.com"
    assert data["name"] == "أحمد منصور"
