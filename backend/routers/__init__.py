from routers.auth import router as auth_router
from routers.appointments import router as appointments_router
from routers.payments import router as payments_router
from routers.uploads import router as uploads_router
from routers.websocket import router as websocket_router

__all__ = [
    "auth_router",
    "appointments_router",
    "payments_router",
    "uploads_router",
    "websocket_router"
]
