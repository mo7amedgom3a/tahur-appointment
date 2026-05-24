from fastapi import WebSocket
from typing import Dict, List, Any
import json

class ConnectionManager:
    """Manages active WebSockets connections and orchestrates real-time event distributions."""
    
    def __init__(self) -> None:
        # Keyed by user_id to map active WebSocket descriptors
        self.active_connections: Dict[int, WebSocket] = {}

    async def connect(self, websocket: WebSocket, user_id: int) -> None:
        """Accepts and registers an incoming WebSocket connection pool slot."""
        await websocket.accept()
        self.active_connections[user_id] = websocket

    def disconnect(self, user_id: int) -> None:
        """Removes a registered WebSocket slot cleanly from the active pool."""
        self.active_connections.pop(user_id, None)

    def is_connected(self, user_id: int) -> bool:
        """Checks if a user is actively connected to the WebSocket gateway."""
        return user_id in self.active_connections

    async def send_to_user(self, user_id: int, event_type: str, payload: Dict[str, Any]) -> None:
        """Dispatches a structured JSON payload to a specific user id."""
        ws = self.active_connections.get(user_id)
        if ws:
            try:
                envelope = {
                    "type": event_type,
                    "payload": payload
                }
                await ws.send_text(json.dumps(envelope))
            except Exception:
                # Connection might have died, prune it
                self.disconnect(user_id)

    async def send_to_room(self, user_ids: List[int], event_type: str, payload: Dict[str, Any]) -> None:
        """Broadcasts a structured JSON payload to multiple users concurrently (e.g., room participants)."""
        for uid in user_ids:
            await self.send_to_user(uid, event_type, payload)

# Instantiate as an exportable singleton
manager = ConnectionManager()
