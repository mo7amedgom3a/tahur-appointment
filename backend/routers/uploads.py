from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from core.dependencies import get_db, get_redis, get_current_user
from models.user import User
from schemas.upload import UploadResponse
from services import upload_service

router = APIRouter()

@router.post("/uploads", response_model=UploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    room_id: int = Form(...),
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> UploadResponse:
    """Processes real-time document uploads and logs metadata inside active rooms."""
    return await upload_service.process_upload(
        db=db,
        redis=redis,
        file=file,
        room_id=room_id,
        uploader_id=current_user.id
    )
