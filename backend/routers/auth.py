from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

from core.dependencies import get_db, get_redis, get_current_user
from core.security import create_access_token
from schemas.auth import LoginRequest, LoginResponse, UserOut
from services import auth_service, presence_service
from models.user import User

router = APIRouter()

@router.post("/auth/login", response_model=LoginResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
) -> LoginResponse:
    """Authenticates patient or doctor, issuing JWT bearer credentials."""
    user = await auth_service.authenticate_user(db, body.email, body.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="بيانات غير صحيحة، حاول مجدداً"  # Arabic text matching frontend specifications
        )

    # Issue token containing user context claims
    token = create_access_token({"sub": str(user.id), "role": user.role})

    # If the user is a doctor, register presence instantly in Redis pool
    if user.role == "DOCTOR":
        await presence_service.register_doctor_online(redis, user.id)

    return LoginResponse(
        user=UserOut.model_validate(user),
        token=token
    )

@router.get("/auth/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Retrieves standard profile parameters for active session restores."""
    return UserOut.model_validate(current_user)
