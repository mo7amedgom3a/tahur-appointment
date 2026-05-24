from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query, status
import json
import redis.asyncio as aioredis
from sqlalchemy.ext.asyncio import AsyncSession

from core.dependencies import get_current_user_ws, get_redis, get_db
from core.websocket_manager import manager
from services import presence_service, matching_service, room_service

router = APIRouter()

@router.websocket("/ws/{user_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    user_id: int,
    token: str = Query(...),            # Received as ws://...?token=JWT_STRING
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
) -> None:
    """Gateway entrypoint coordinating all low-latency full-duplex socket interactions."""
    # 1. Authenticate user parameters over the query token
    user = await get_current_user_ws(token, db)
    if not user or user.id != user_id:
        await websocket.close(
            code=status.WS_1008_POLICY_VIOLATION, 
            reason="Unauthorized access"
        )
        return

    # 2. Register socket connection descriptors
    await manager.connect(websocket, user_id)

    try:
        while True:
            # 3. Block and listen for incoming events from the client
            raw = await websocket.receive_text()
            event = json.loads(raw)
            
            event_type = event.get("type")
            payload = event.get("payload", {})

            # 4. Route incoming events to respective service handlers
            if event_type == "HEARTBEAT":
                # Keeps doctors online
                await presence_service.handle_heartbeat(redis, user_id)

            elif event_type == "INVITATION_RESPONSE":
                # Handles acceptance/decline responses from doctors
                await matching_service.handle_invitation_response(
                    redis=redis,
                    db=db,
                    doctor_id=user_id,
                    appointment_id=payload.get("appointment_id"),
                    response=payload.get("response")  # "ACCEPT" | "REJECT"
                )

            elif event_type == "CHAT_MESSAGE":
                # Processes new chat messages in active rooms
                await room_service.handle_chat_message(
                    db=db,
                    sender_id=user_id,
                    room_id=payload.get("room_id"),
                    content=payload.get("message")
                )

    except WebSocketDisconnect:
        # 5. Clean up connection references on client disconnections
        manager.disconnect(user_id)
        if user.role == "DOCTOR":
            await presence_service.remove_doctor_from_pool(redis, user_id)
