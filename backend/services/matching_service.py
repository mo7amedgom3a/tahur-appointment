import asyncio
import json
from typing import Dict, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import redis.asyncio as aioredis

from models.appointment import Appointment
from models.user import User
from core.enums import AppointmentStatus
from core.websocket_manager import manager
from config import settings

# Thread-safe synchronization tables mapping live matching states to coroutine alerts
_invitation_events: Dict[int, asyncio.Event] = {}
_invitation_responses: Dict[int, str] = {}   # Map stores "ACCEPT" | "REJECT" choices

async def run_matching_loop(
    db: AsyncSession,
    redis: aioredis.Redis,
    appointment_id: int,
    patient_id: int,
    specialty: str,
) -> None:
    """Stateful background task managing sequential doctor match iterations."""
    try:
        # Step 1: Transition appointment status to MATCHING
        await _update_appointment_status(db, appointment_id, AppointmentStatus.MATCHING)
        await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "MATCHING"})

        # Step 2: Fetch and rank online doctors matching requested specialty
        online_ids_raw = await redis.smembers("doctors:online")
        online_ids = [int(uid) for uid in online_ids_raw]
        
        doctors = await _get_ranked_doctors(db, online_ids, specialty)

        if not doctors:
            await _update_appointment_status(db, appointment_id, AppointmentStatus.EXPIRED)
            await manager.send_to_user(patient_id, "MATCHING_EXPIRED", {
                "appointment_id": appointment_id,
                "reason": "NO_DOCTORS_AVAILABLE"
            })
            return

        # Step 3: Initialize matching trackers in Redis
        doctor_ids = [d.id for d in doctors]
        await redis.hset(f"matching:active:{appointment_id}", mapping={
            "index": "0",
            "doctors": json.dumps(doctor_ids),
            "current_doctor": str(doctor_ids[0]),
        })

        # Fetch Patient profile for invitation context
        patient = await db.get(User, patient_id)
        patient_name = patient.name if patient else "مريض"

        # Step 4: Run the sequential invitation loop
        for index, doctor in enumerate(doctors):
            # Update loop status trackers
            await redis.hset(f"matching:active:{appointment_id}", mapping={
                "index": str(index),
                "current_doctor": str(doctor.id),
            })

            # Allocate countdown synchronization event
            event = asyncio.Event()
            _invitation_events[appointment_id] = event

            # Dispatch invitation WebSocket notice to doctor
            await manager.send_to_user(doctor.id, "APPOINTMENT_INVITATION", {
                "appointment_id": appointment_id,
                "patient_name": patient_name,
                "specialty": specialty,
                "timeout_seconds": settings.INVITATION_TIMEOUT_SECONDS,
            })
            await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "INVITATION_SENT"})

            # Await doctor choice or automatic timeout expiration
            try:
                await asyncio.wait_for(
                    event.wait(), 
                    timeout=float(settings.INVITATION_TIMEOUT_SECONDS)
                )
                response = _invitation_responses.pop(appointment_id, "REJECT")
            except asyncio.TimeoutError:
                response = "REJECT"
            finally:
                _invitation_events.pop(appointment_id, None)

            if response == "ACCEPT":
                # Reserve the doctor for 5 minutes (TTL) during payment phase
                await redis.setex(
                    f"appointment:reservation:{appointment_id}",
                    settings.PAYMENT_RESERVATION_TTL_SECONDS,
                    str(doctor.id)
                )
                
                await _update_appointment_status(
                    db, 
                    appointment_id, 
                    AppointmentStatus.PAYMENT_PENDING, 
                    doctor_id=doctor.id
                )
                
                await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "PAYMENT_PENDING"})
                await redis.delete(f"matching:active:{appointment_id}")
                return  # Success: doctor accepted and locked in

            # If rejected or timed out: loop continues to next doctor

        # Step 5: If all matching attempts are exhausted
        await _update_appointment_status(db, appointment_id, AppointmentStatus.EXPIRED)
        await manager.send_to_user(patient_id, "MATCHING_EXPIRED", {
            "appointment_id": appointment_id,
            "reason": "ALL_DOCTORS_REJECTED",
        })
        await redis.delete(f"matching:active:{appointment_id}")
        
    finally:
        # Guarantee session is cleanly closed on task completion to prevent leaks
        await db.close()

async def handle_invitation_response(
    redis: aioredis.Redis,
    db: AsyncSession,
    doctor_id: int,
    appointment_id: int,
    response: str,
) -> None:
    """Receives invitation response from WebSocket gateway and unblocks loop worker."""
    event = _invitation_events.get(appointment_id)
    if event:
        _invitation_responses[appointment_id] = response
        event.set()

async def _update_appointment_status(
    db: AsyncSession, 
    appointment_id: int, 
    status: str, 
    doctor_id: Optional[int] = None
) -> None:
    """Helper method executing database state modifications safely within sessions."""
    result = await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    appointment = result.scalar_one_or_none()
    if appointment:
        appointment.status = status
        if doctor_id is not None:
            appointment.doctor_id = doctor_id
        await db.commit()

async def _get_ranked_doctors(db: AsyncSession, online_ids: List[int], specialty: str) -> List[User]:
    """Retrieves online doctors matching specialty and sorts them by descending rating."""
    if not online_ids:
        return []
        
    result = await db.execute(
        select(User).where(
            User.id.in_(online_ids),
            User.role == "DOCTOR",
            User.specialty == specialty
        ).order_by(User.rating.desc(), User.id.asc())
    )
    return list(result.scalars().all())
