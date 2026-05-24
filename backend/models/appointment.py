from datetime import datetime
from typing import Optional
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class Appointment(Base):
    """ORM mapping representing consultation requests, live match loops, and transaction states."""
    __tablename__ = "appointments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    doctor_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    specialty: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="REQUESTED")
    # STATUS: REQUESTED | MATCHING | PAYMENT_PENDING | CONFIRMED | REJECTED | EXPIRED | COMPLETED
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    # Relationships
    patient: Mapped["User"] = relationship("User", foreign_keys=[patient_id], back_populates="patient_appointments")
    doctor: Mapped[Optional["User"]] = relationship("User", foreign_keys=[doctor_id], back_populates="doctor_appointments")
    room: Mapped[Optional["ConsultationRoom"]] = relationship("ConsultationRoom", back_populates="appointment", uselist=False)
