from typing import Optional
from pydantic import BaseModel, Field

class LoginRequest(BaseModel):
    email: str = Field(..., description="User login email address")
    password: str = Field(..., min_length=6, description="User password")

class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    specialty: Optional[str] = None
    rating: Optional[float] = None

    model_config = {"from_attributes": True}

class LoginResponse(BaseModel):
    user: UserOut
    token: str
