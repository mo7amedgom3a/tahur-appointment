from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from models.appointment import Appointment
from models.consultation_room import ConsultationRoom
from models.user import User
from core.enums import AppointmentStatus, RoomStatus
from core.websocket_manager import manager
from schemas.payment import PaymentWebhookRequest, PaymentWebhookResponse

async def process_payment_webhook(
    db: AsyncSession,
    redis: aioredis.Redis,
    body: PaymentWebhookRequest,
) -> PaymentWebhookResponse:
    """Processes sandbox webhook updates, activating consultation rooms upon payment success."""
    appointment_id = body.appointment_id

    if body.status == "succeeded":
        # 1. Fetch reserved doctor mapping from Redis presence cache
        reserved_doctor_str = await redis.get(f"appointment:reservation:{appointment_id}")
        if not reserved_doctor_str:
            raise HTTPException(
                status_code=status.HTTP_410_GONE, 
                detail="Reservation has expired or is invalid"
            )
        doctor_id = int(reserved_doctor_str)

        # 2. Update appointment status in relational SQLite store
        appointment = await db.get(Appointment, appointment_id)
        if not appointment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, 
                detail="Appointment not found"
            )
        appointment.status = AppointmentStatus.CONFIRMED
        appointment.doctor_id = doctor_id

        # 3. Create active consultation room record
        room = ConsultationRoom(
            appointment_id=appointment_id,
            status=RoomStatus.ACTIVE
        )
        db.add(room)
        await db.flush()  # Extract auto-generated ID
        room_id = room.id
        await db.commit()

        # 4. Release Redis cache reservations
        await redis.delete(f"appointment:reservation:{appointment_id}")
        await redis.delete(f"matching:active:{appointment_id}")

        # 5. Retrieve usernames to populate WebSockets notifications
        doctor = await db.get(User, doctor_id)
        patient = await db.get(User, appointment.patient_id)
        
        doctor_name = doctor.name if doctor else "طبيب"
        patient_name = patient.name if patient else "مريض"

        # 6. Broadcast starting signaling notifications to both clients
        payload = {
            "room_id": room_id,
            "appointment_id": appointment_id,
            "patient_name": patient_name,
            "doctor_name": doctor_name,
            "specialty": appointment.specialty,
        }
        await manager.send_to_user(appointment.patient_id, "CONSULTATION_STARTED", payload)
        await manager.send_to_user(doctor_id, "CONSULTATION_STARTED", payload)

    else:
        # Payment failure simulation
        appointment = await db.get(Appointment, appointment_id)
        if appointment:
            appointment.status = AppointmentStatus.REJECTED
            await db.commit()
            
        await redis.delete(f"appointment:reservation:{appointment_id}")
        await manager.send_to_user(
            appointment.patient_id, 
            "PAYMENT_EXPIRED", 
            {"appointment_id": appointment_id}
        )

    return PaymentWebhookResponse(status="processed")
