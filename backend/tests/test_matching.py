import asyncio
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from core.security import get_password_hash
from models.user import User
from models.appointment import Appointment
from core.enums import AppointmentStatus

@pytest.fixture(autouse=True)
async def seed_matching_users(db_session: AsyncSession) -> None:
    """Pre-seeds patient accounts for testing matching actions."""
    hashed_pw = get_password_hash("123456")
    patient = User(
        name="أحمد منصور",
        email="patient_match@tahur.com",
        password=hashed_pw,
        role="PATIENT"
    )
    db_session.add(patient)
    await db_session.commit()

@pytest.mark.asyncio
async def test_appointment_request_success(client: AsyncClient, db_session: AsyncSession) -> None:
    """Verifies that submitting specialty requests returns 200 and spawns matching loops."""
    # 1. Login patient
    login_response = await client.post("/auth/login", json={
        "email": "patient_match@tahur.com",
        "password": "123456"
    })
    token = login_response.json()["token"]
    
    # 2. Submit consultation request
    headers = {"Authorization": f"Bearer {token}"}
    response = await client.post(
        "/appointments/request", 
        json={"specialty": "Cardiology"},
        headers=headers
    )
    
    assert response.status_code == 200
    data = response.json()
    assert "appointment_id" in data
    assert data["status"] == AppointmentStatus.REQUESTED

    # 3. Give background loop task time to execute
    await asyncio.sleep(0.5)

    # 4. Check status in DB. Since Redis online doctors set is empty, it should be EXPIRED
    appt_id = data["appointment_id"]
    db_session.expire_all() # Reset session cache to fetch fresh fields
    result = await db_session.execute(select(Appointment).where(Appointment.id == appt_id))
    appt = result.scalar_one()
    assert appt.status == AppointmentStatus.EXPIRED
