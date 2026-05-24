from datetime import datetime
from pydantic import BaseModel

class MessageOut(BaseModel):
    id: int
    room_id: int
    sender_id: int
    content: str
    type: str
    created_at: datetime

    model_config = {"from_attributes": True}
