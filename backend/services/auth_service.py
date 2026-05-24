from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from models.user import User
from core.security import verify_password

async def authenticate_user(db: AsyncSession, email: str, password: str) -> Optional[User]:
    """Queries SQLite for specific email credentials and matches bcrypt passwords."""
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    
    if not user:
        return None
        
    if not verify_password(password, user.password):
        return None
        
    return user
