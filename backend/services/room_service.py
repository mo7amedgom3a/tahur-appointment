from datetime import datetime
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from models.consultation_room import ConsultationRoom
from models.message import Message
from models.appointment import Appointment
from models.user import User
from core.enums import RoomStatus, AppointmentStatus, MessageType, UserRole
from core.websocket_manager import manager

async def handle_chat_message(
    db: AsyncSession,
    sender_id: int,
    room_id: int,
    content: str,
) -> None:
    """Saves incoming messages in SQLite and broadcasts them to room participants."""
    # 1. Fetch room details, verifying it exists and is active
    room = await db.get(ConsultationRoom, room_id)
    if not room or room.status != RoomStatus.ACTIVE:
        return

    # 2. Add message to SQLite
    message = Message(
        room_id=room_id,
        sender_id=sender_id,
        content=content,
        type=MessageType.TEXT
    )
    db.add(message)
    await db.commit()
    await db.refresh(message)

    # 3. Retrieve patient and doctor IDs from appointment
    appointment = await db.get(Appointment, room.appointment_id)
    if not appointment:
        return
        
    sender = await db.get(User, sender_id)
    sender_role = sender.role if sender else UserRole.PATIENT

    # 4. Broadcast message to both participants
    payload = {
        "id": message.id,
        "room_id": room_id,
        "message": content,
        "sender_id": sender_id,
        "sender_role": sender_role,
        "created_at": message.created_at.isoformat()
    }
    
    participants = [appointment.patient_id, appointment.doctor_id]
    await manager.send_to_room(participants, "CHAT_MESSAGE", payload)

async def close_consultation_room(
    db: AsyncSession,
    room_id: int,
    user_id: int,
) -> dict:
    """Closes an active consultation room, marking the appointment as completed."""
    # 1. Fetch room & verifying exists
    room = await db.get(ConsultationRoom, room_id)
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Consultation room not found"
        )
        
    if room.status == RoomStatus.CLOSED:
        return {"status": "already_closed"}

    # 2. Fetch appointment to verify access
    appointment = await db.get(Appointment, room.appointment_id)
    if not appointment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Linked appointment not found"
        )

    if user_id not in [appointment.patient_id, appointment.doctor_id]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a participant in this consultation"
        )

    # 3. Transition room and appointment statuses
    room.status = RoomStatus.CLOSED
    room.closed_at = datetime.now()
    appointment.status = AppointmentStatus.COMPLETED
    await db.commit()

    # 4. Notify both participants over WebSockets
    payload = {
        "room_id": room_id,
        "appointment_id": appointment.id
    }
    participants = [appointment.patient_id, appointment.doctor_id]
    await manager.send_to_room(participants, "CONSULTATION_ENDED", payload)

    return {"status": "closed"}
