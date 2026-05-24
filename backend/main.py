import asyncio
from contextlib import asynccontextmanager
from typing import AsyncGenerator
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from database import init_db, AsyncSessionLocal
from redis_client import get_redis as get_redis_client, close_redis
from models.user import User
from models.appointment import Appointment
from core.enums import AppointmentStatus
from core.websocket_manager import manager
from core.security import get_password_hash
from routers import auth_router, appointments_router, payments_router, uploads_router, websocket_router

async def payment_expiry_scanner() -> None:
    """Background task running indefinitely, scanning and releasing expired payment bookings."""
    while True:
        try:
            await asyncio.sleep(30)  # Scan every 30 seconds
            
            async with AsyncSessionLocal() as db:
                # Query all appointments stuck in PAYMENT_PENDING state
                result = await db.execute(
                    select(Appointment).where(Appointment.status == AppointmentStatus.PAYMENT_PENDING)
                )
                pending_appointments = result.scalars().all()
                
                redis = await get_redis_client()
                
                for appt in pending_appointments:
                    # If the Redis reservation lock has expired, mark state REJECTED
                    key_exists = await redis.exists(f"appointment:reservation:{appt.id}")
                    if not key_exists:
                        appt.status = AppointmentStatus.REJECTED
                        await db.commit()
                        
                        # Notify the patient client that payment time has expired
                        await manager.send_to_user(
                            appt.patient_id,
                            "PAYMENT_EXPIRED",
                            {"appointment_id": appt.id}
                        )
        except Exception as e:
            # Silent print in logs
            print(f"Error in payment expiry scanner background worker: {e}")

async def seed_demo_accounts() -> None:
    """Pre-populates SQLite with designated prototype credential sets on initial run."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(User))
        exists = result.scalars().first()
        if exists is None:
            hashed_pw = get_password_hash("123456")
            
            patient = User(
                name="أحمد منصور",
                email="patient@tahur.com",
                password=hashed_pw,
                role="PATIENT"
            )
            
            # Rank 1 Doctor: Rating 4.9
            doctor_a = User(
                name="د. خالد منصور",
                email="doctor3@tahur.com",
                password=hashed_pw,
                role="DOCTOR",
                specialty="Cardiology",
                rating=4.9
            )
            
            # Rank 2 Doctor: Rating 4.8
            doctor_b = User(
                name="د. محمد الأحمدي",
                email="doctor@tahur.com",
                password=hashed_pw,
                role="DOCTOR",
                specialty="Cardiology",
                rating=4.8
            )
            
            # Rank 3 Doctor: Rating 4.6
            doctor_c = User(
                name="د. سارة جينكينز",
                email="doctor2@tahur.com",
                password=hashed_pw,
                role="DOCTOR",
                specialty="Cardiology",
                rating=4.6
            )
            
            db.add_all([patient, doctor_a, doctor_b, doctor_c])
            await db.commit()
            print("Tahur DB successfully pre-seeded with demo profiles!")

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Manages system startup configurations and cleanly releases sockets on shutdown."""
    # Startup Lifespan
    await init_db()
    await seed_demo_accounts()
    
    # Run payment expiration scanner as a background asyncio task loop
    scanner_task = asyncio.create_task(payment_expiry_scanner())
    
    yield
    
    # Shutdown Lifespan
    scanner_task.cancel()
    await close_redis()

# App factory initialization
app = FastAPI(
    title="Tahur Real-Time API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs"
)

# CORS middleware configurations supporting React / Vite frontends
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount local uploads static directory
import os
os.makedirs("./uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="./uploads"), name="uploads")

# Mount API Routers
app.include_router(auth_router,         prefix="", tags=["Auth"])
app.include_router(appointments_router, prefix="", tags=["Appointments"])
app.include_router(payments_router,     prefix="", tags=["Payments"])
app.include_router(uploads_router,      prefix="", tags=["Uploads"])
app.include_router(websocket_router,    prefix="", tags=["WebSocket"])
