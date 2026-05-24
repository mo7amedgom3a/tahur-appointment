import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from core.security import get_password_hash
from models.user import User
from models.appointment import Appointment
from models.consultation_room import ConsultationRoom
from core.enums import AppointmentStatus, RoomStatus
from .conftest import MockRedis

@pytest.fixture
async def seed_payment_data(db_session: AsyncSession) -> dict:
    """Pre-seeds patient, doctor, and active PAYMENT_PENDING appointment."""
    hashed_pw = get_password_hash("123456")
    
    patient = User(
        name="أحمد منصور",
        email="patient_pay@tahur.com",
        password=hashed_pw,
        role="PATIENT"
    )
    
    doctor = User(
        name="د. محمد الأحمدي",
        email="doctor_pay@tahur.com",
        password=hashed_pw,
        role="DOCTOR",
        specialty="Cardiology",
        rating=4.8
    )
    
    db_session.add_all([patient, doctor])
    await db_session.flush()

    appointment = Appointment(
        patient_id=patient.id,
        doctor_id=doctor.id,
        specialty="Cardiology",
        status=AppointmentStatus.PAYMENT_PENDING
    )
    db_session.add(appointment)
    await db_session.commit()

    return {
        "patient": patient,
        "doctor": doctor,
        "appointment": appointment
    }

@pytest.mark.asyncio
async def test_create_checkout_session(client: AsyncClient, seed_payment_data: dict) -> None:
    """Validates patient requests generate correct fake checkout URLs."""
    patient = seed_payment_data["patient"]
    appt = seed_payment_data["appointment"]

    # Authenticate Patient
    login_response = await client.post("/auth/login", json={
        "email": patient.email,
        "password": "123456"
    })
    token = login_response.json()["token"]

    headers = {"Authorization": f"Bearer {token}"}
    response = await client.post(
        "/payments/create-session",
        json={"appointment_id": appt.id},
        headers=headers
    )

    assert response.status_code == 200
    assert response.json()["payment_url"] == f"/fake-checkout/{appt.id}"

@pytest.mark.asyncio
async def test_payment_webhook_succeeded(
    client: AsyncClient, 
    seed_payment_data: dict, 
    mock_redis: MockRedis, 
    db_session: AsyncSession
) -> None:
    """Tests Stripe payment webhooks succeeding, resulting in room creations and status confirmations."""
    appt = seed_payment_data["appointment"]
    doctor = seed_payment_data["doctor"]
    appt_id = appt.id

    # 1. Establish the doctor reservation key inside the Redis mock
    await mock_redis.setex(f"appointment:reservation:{appt_id}", 300, str(doctor.id))

    # 2. Invoke the simulated payment webhook
    payload = {
        "appointment_id": appt_id,
        "status": "succeeded"
    }
    response = await client.post("/webhooks/payment", json=payload)
    assert response.status_code == 200
    assert response.json()["status"] == "processed"

    # 3. Verify SQLite Appointment is now CONFIRMED
    db_session.expire_all()
    db_appt_result = await db_session.execute(select(Appointment).where(Appointment.id == appt_id))
    db_appt = db_appt_result.scalar_one()
    assert db_appt.status == AppointmentStatus.CONFIRMED

    # 4. Verify SQLite Consultation Room is ACTIVE
    db_room_result = await db_session.execute(select(ConsultationRoom).where(ConsultationRoom.appointment_id == appt_id))
    db_room = db_room_result.scalar_one()
    assert db_room.status == RoomStatus.ACTIVE

    # 5. Verify Redis lock reservation has been cleanly released
    redis_lock_exists = await mock_redis.exists(f"appointment:reservation:{appt_id}")
    assert not redis_lock_exists

@pytest.mark.asyncio
async def test_payment_webhook_failed(
    client: AsyncClient, 
    seed_payment_data: dict, 
    mock_redis: MockRedis, 
    db_session: AsyncSession
) -> None:
    """Tests Stripe payment webhooks failing, causing appointment rejection and release of locks."""
    appt = seed_payment_data["appointment"]
    doctor = seed_payment_data["doctor"]
    appt_id = appt.id

    await mock_redis.setex(f"appointment:reservation:{appt_id}", 300, str(doctor.id))

    payload = {
        "appointment_id": appt_id,
        "status": "failed"
    }
    response = await client.post("/webhooks/payment", json=payload)
    assert response.status_code == 200
    assert response.json()["status"] == "processed"

    # Verify SQLite Appointment state is REJECTED
    db_session.expire_all()
    db_appt_result = await db_session.execute(select(Appointment).where(Appointment.id == appt_id))
    db_appt = db_appt_result.scalar_one()
    assert db_appt.status == AppointmentStatus.REJECTED

    # Verify Redis lock reservation has been cleanly released
    redis_lock_exists = await mock_redis.exists(f"appointment:reservation:{appt_id}")
    assert not redis_lock_exists
