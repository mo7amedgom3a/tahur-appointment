import asyncio
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import redis.asyncio as aioredis

from core.dependencies import get_db, get_redis, get_current_user
from core.enums import UserRole, AppointmentStatus
from models.user import User
from models.appointment import Appointment
from database import AsyncSessionLocal
from schemas.appointment import AppointmentRequest, AppointmentCreatedResponse, AppointmentOut
from services import matching_service, room_service

router = APIRouter()

@router.post("/appointments/request", response_model=AppointmentCreatedResponse)
async def request_appointment(
    body: AppointmentRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> AppointmentCreatedResponse:
    """Creates a new appointment request and launches the asynchronous matching engine."""
    # 1. Enforce that only patient roles can submit consultation match requests
    if current_user.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only patients can request consultations"
        )

    # 2. Insert new appointment record
    appointment = Appointment(
        patient_id=current_user.id,
        specialty=body.specialty,
        status=AppointmentStatus.REQUESTED
    )
    db.add(appointment)
    await db.flush()  # Extract auto-generated primary key
    appointment_id = appointment.id
    await db.commit()

    # 3. Spin up background matching engine task as fire-and-forget
    asyncio.create_task(
        matching_service.run_matching_loop(
            db=AsyncSessionLocal(),  # Provide fresh SQLite session context
            redis=redis,
            appointment_id=appointment_id,
            patient_id=current_user.id,
            specialty=body.specialty
        )
    )

    return AppointmentCreatedResponse(
        appointment_id=appointment_id,
        status=AppointmentStatus.REQUESTED
    )

@router.get("/appointments/{id}", response_model=AppointmentOut)
async def get_appointment(
    id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AppointmentOut:
    """Retrieves appointment details, ensuring context security checks are verified."""
    result = await db.execute(select(Appointment).where(Appointment.id == id))
    appointment = result.scalar_one_or_none()
    
    if not appointment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Appointment not found"
        )

    # 2. Guarantee that caller belongs to the appointment scope (patient or doctor)
    if current_user.id not in [appointment.patient_id, appointment.doctor_id]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to view this appointment status"
        )

    return AppointmentOut.model_validate(appointment)

@router.post("/rooms/{room_id}/close")
async def close_room(
    room_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Ends the consultation room lifecycle and transitions the appointment to COMPLETED."""
    return await room_service.close_consultation_room(db, room_id, current_user.id)
