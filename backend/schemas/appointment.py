from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class AppointmentRequest(BaseModel):
    specialty: str

class AppointmentOut(BaseModel):
    id: int
    patient_id: int
    doctor_id: Optional[int]
    specialty: str
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

class AppointmentCreatedResponse(BaseModel):
    appointment_id: int
    status: str
