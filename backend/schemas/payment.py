from pydantic import BaseModel
from typing import Literal

class PaymentSessionRequest(BaseModel):
    appointment_id: int

class PaymentSessionResponse(BaseModel):
    payment_url: str
    doctor_name: str
    doctor_specialty: str
    doctor_rating: float

class PaymentWebhookRequest(BaseModel):
    appointment_id: int
    status: Literal["succeeded", "failed"]

class PaymentWebhookResponse(BaseModel):
    status: str
