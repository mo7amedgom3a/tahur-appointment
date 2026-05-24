from datetime import datetime
from typing import List, Optional
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class ConsultationRoom(Base):
    """ORM mapping representing active or archived real-time doctor-patient channels."""
    __tablename__ = "consultation_rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    appointment_id: Mapped[int] = mapped_column(Integer, ForeignKey("appointments.id"), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")  # ACTIVE | CLOSED
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Relationships
    appointment: Mapped["Appointment"] = relationship("Appointment", back_populates="room")
    messages: Mapped[List["Message"]] = relationship("Message", back_populates="room", cascade="all, delete-orphan")
    uploads: Mapped[List["Upload"]] = relationship("Upload", back_populates="room", cascade="all, delete-orphan")
