from datetime import datetime
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class Message(Base):
    """ORM mapping representing conversation items inside a consultation room."""
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    room_id: Mapped[int] = mapped_column(Integer, ForeignKey("consultation_rooms.id"), nullable=False, index=True)
    sender_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    content: Mapped[str] = mapped_column(String(4000), nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False, default="TEXT")  # TEXT | FILE
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # Relationships
    room: Mapped["ConsultationRoom"] = relationship("ConsultationRoom", back_populates="messages")
    sender: Mapped["User"] = relationship("User")
