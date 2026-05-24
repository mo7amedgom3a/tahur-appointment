from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from core.dependencies import get_db, get_redis, get_current_user
from core.enums import AppointmentStatus
from models.user import User
from models.appointment import Appointment
from schemas.payment import PaymentSessionRequest, PaymentSessionResponse, PaymentWebhookRequest, PaymentWebhookResponse
from services import payment_service

router = APIRouter()

@router.post("/payments/create-session", response_model=PaymentSessionResponse)
async def create_payment_session(
    body: PaymentSessionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaymentSessionResponse:
    """Creates a simulated sandbox payment gateway redirect URL for patients."""
    appointment = await db.get(Appointment, body.appointment_id)
    if not appointment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Appointment not found"
        )

    # 1. Enforce that only the requesting patient can process payments
    if appointment.patient_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to pay for this appointment"
        )

    # 2. Check that the matching engine has marked the appointment state appropriately
    if appointment.status != AppointmentStatus.PAYMENT_PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Appointment is not ready for payment checkout"
        )

    # 3. Retrieve dynamic doctor details assigned to this appointment
    doctor = await db.get(User, appointment.doctor_id)
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned doctor not found"
        )

    # Return the simulated Stripe checkout URL route and dynamic doctor details
    fake_checkout_url = f"/fake-checkout/{body.appointment_id}"
    return PaymentSessionResponse(
        payment_url=fake_checkout_url,
        doctor_name=doctor.name,
        doctor_specialty=doctor.specialty,
        doctor_rating=doctor.rating or 5.0,
    )

@router.post("/webhooks/payment", response_model=PaymentWebhookResponse)
async def payment_webhook(
    body: PaymentWebhookRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
) -> PaymentWebhookResponse:
    """Simulates payment webhook notifications from Stripe gateways."""
    return await payment_service.process_payment_webhook(db, redis, body)
