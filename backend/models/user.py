from datetime import datetime
from typing import List, Optional
from sqlalchemy import Integer, String, Float, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class User(Base):
    """ORM mapping representing patient and doctor profiles and application access criteria."""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password: Mapped[str] = mapped_column(String(255), nullable=False)       # hashed with bcrypt
    role: Mapped[str] = mapped_column(String(20), nullable=False)        # "PATIENT" | "DOCTOR"
    specialty: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    rating: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # Back-populating Relationships
    patient_appointments: Mapped[List["Appointment"]] = relationship(
        "Appointment", foreign_keys="Appointment.patient_id", back_populates="patient"
    )
    doctor_appointments: Mapped[List["Appointment"]] = relationship(
        "Appointment", foreign_keys="Appointment.doctor_id", back_populates="doctor"
    )
