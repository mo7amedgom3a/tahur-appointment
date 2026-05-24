import os
import uuid
import aiofiles
from pathlib import Path
from fastapi import UploadFile, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from models.consultation_room import ConsultationRoom
from models.upload import Upload
from models.message import Message
from models.appointment import Appointment
from core.enums import RoomStatus, MessageType
from core.websocket_manager import manager
from config import settings
from schemas.upload import UploadResponse

async def process_upload(
    db: AsyncSession,
    redis: aioredis.Redis,
    file: UploadFile,
    room_id: int,
    uploader_id: int,
) -> UploadResponse:
    """Saves uploaded files to local disk and notifies room participants."""
    # 1. Fetch room & verify active status
    room = await db.get(ConsultationRoom, room_id)
    if not room or room.status != RoomStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Active consultation room not found"
        )

    # 2. Check file size limits
    content = await file.read()
    size_mb = len(content) / (1024 * 1024)
    if size_mb > settings.MAX_FILE_SIZE_MB:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_FILE_SIZE_MB}MB"
        )

    # 3. Create upload directory if it does not exist
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

    # 4. Save file payload to storage disk asynchronously
    safe_filename = f"{uuid.uuid4()}-{file.filename}"
    file_path = Path(settings.UPLOAD_DIR) / safe_filename
    
    async with aiofiles.open(file_path, "wb") as out_file:
        await out_file.write(content)

    file_url = f"/uploads/{safe_filename}"
    
    # Format size string
    if len(content) < 1024 * 1024:
        file_size_str = f"{len(content) / 1024:.1f} KB"
    else:
        file_size_str = f"{len(content) / (1024 * 1024):.1f} MB"

    # 5. Save upload records to database
    upload_record = Upload(
        room_id=room_id,
        uploader_id=uploader_id,
        file_name=file.filename or "unknown",
        file_path=str(file_path),
        file_url=file_url,
        file_size=file_size_str
    )
    db.add(upload_record)

    # 6. Append automatic conversation message item indicating file upload
    message_record = Message(
        room_id=room_id,
        sender_id=uploader_id,
        content=file_url,
        type=MessageType.FILE
    )
    db.add(message_record)
    await db.commit()

    # 7. Broadcast notice to both room participants
    appointment = await db.get(Appointment, room.appointment_id)
    if appointment:
        payload = {
            "room_id": room_id,
            "file_url": file_url,
            "file_name": file.filename or "file",
            "uploader_id": uploader_id
        }
        participants = [appointment.patient_id, appointment.doctor_id]
        await manager.send_to_room(participants, "FILE_UPLOADED", payload)

    return UploadResponse(
        file_url=file_url,
        file_name=file.filename or "file",
        file_size=file_size_str
    )
