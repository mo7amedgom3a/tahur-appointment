# Tahur — Backend Implementation Requirements
## FastAPI · SQLite · Redis · WebSockets

---

## Table of Contents

1. [Project Structure](#1-project-structure)
2. [Tech Stack & Dependencies](#2-tech-stack--dependencies)
3. [Configuration & Environment](#3-configuration--environment)
4. [Database Layer — SQLite + SQLAlchemy](#4-database-layer--sqlite--sqlalchemy)
5. [Redis Layer — Presence & Session Cache](#5-redis-layer--presence--session-cache)
6. [SQLAlchemy Models](#6-sqlalchemy-models)
7. [Pydantic Schemas](#7-pydantic-schemas)
8. [WebSocket Gateway](#8-websocket-gateway)
9. [REST API Endpoints](#9-rest-api-endpoints)
10. [Matching Engine — Core Service](#10-matching-engine--core-service)
11. [Payment Simulation Service](#11-payment-simulation-service)
12. [File Upload Service](#12-file-upload-service)
13. [Frontend ↔ Backend Interaction Map](#13-frontend--backend-interaction-map)
14. [Failure Modes & Resiliency](#14-failure-modes--resiliency)
15. [CORS & Middleware](#15-cors--middleware)

---

## 1. Project Structure

```
tahur-backend/
├── main.py                         # FastAPI app factory, router mounts, lifespan
├── config.py                       # Settings via pydantic-settings
├── database.py                     # SQLAlchemy engine, session factory, Base
├── redis_client.py                 # Async Redis connection singleton
│
├── models/                         # SQLAlchemy ORM models
│   ├── __init__.py
│   ├── user.py
│   ├── appointment.py
│   ├── consultation_room.py
│   ├── message.py
│   └── upload.py
│
├── schemas/                        # Pydantic request/response schemas
│   ├── __init__.py
│   ├── auth.py
│   ├── appointment.py
│   ├── payment.py
│   ├── message.py
│   └── upload.py
│
├── routers/                        # FastAPI routers (one per domain)
│   ├── __init__.py
│   ├── auth.py                     # POST /auth/login, GET /auth/me
│   ├── appointments.py             # POST /appointments/request, GET /appointments/{id}
│   ├── payments.py                 # POST /payments/create-session, POST /webhooks/payment
│   ├── uploads.py                  # POST /uploads
│   └── websocket.py                # WS /ws/{user_id}
│
├── services/                       # Business logic layer
│   ├── __init__.py
│   ├── auth_service.py             # Login, JWT encode/decode
│   ├── matching_service.py         # Sequential matching engine (async loop)
│   ├── payment_service.py          # Session creation, webhook processing
│   ├── room_service.py             # Room creation, chat persistence, close logic
│   └── presence_service.py         # Redis heartbeat management
│
├── core/
│   ├── __init__.py
│   ├── websocket_manager.py        # ConnectionManager class
│   ├── dependencies.py             # FastAPI Depends: get_db, get_current_user, get_redis
│   ├── security.py                 # JWT creation & verification
│   └── enums.py                    # AppointmentStatus, UserRole, MessageType, etc.
│
└── uploads/                        # Local file storage directory (served as static)
```

---

## 2. Tech Stack & Dependencies

```toml
# requirements.txt
fastapi==0.111.0
uvicorn[standard]==0.29.0
sqlalchemy==2.0.30
aiosqlite==0.20.0                  # Async SQLite driver
redis[asyncio]==5.0.4              # Async Redis client
pydantic==2.7.1
pydantic-settings==2.2.1
python-jose[cryptography]==3.3.0   # JWT
passlib[bcrypt]==1.7.4             # Password hashing
python-multipart==0.0.9            # File uploads
aiofiles==23.2.1                   # Async file I/O
```

---

## 3. Configuration & Environment

### `config.py`
```python
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # App
    APP_NAME: str = "Tahur API"
    DEBUG: bool = True

    # JWT
    SECRET_KEY: str = "tahur-super-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./tahur.db"

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # File Uploads
    UPLOAD_DIR: str = "./uploads"
    MAX_FILE_SIZE_MB: int = 10

    # Matching Engine
    INVITATION_TIMEOUT_SECONDS: int = 20
    PAYMENT_RESERVATION_TTL_SECONDS: int = 300   # 5 minutes
    DOCTOR_PRESENCE_TTL_SECONDS: int = 15         # Heartbeat window

    class Config:
        env_file = ".env"

settings = Settings()
```

### `.env` (development)
```env
SECRET_KEY=tahur-dev-secret
REDIS_URL=redis://localhost:6379/0
DATABASE_URL=sqlite+aiosqlite:///./tahur.db
DEBUG=true
```

---

## 4. Database Layer — SQLite + SQLAlchemy

### `database.py`
```python
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from config import settings

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    connect_args={"check_same_thread": False},
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

class Base(DeclarativeBase):
    pass

async def init_db():
    """Create all tables on startup."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
```

### How the DB Session is injected (Dependency)

Every router endpoint that needs DB access receives a session via FastAPI's `Depends`:

```python
# core/dependencies.py
from sqlalchemy.ext.asyncio import AsyncSession
from database import AsyncSessionLocal

async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
```

Usage in a router:
```python
@router.get("/appointments/{id}")
async def get_appointment(id: int, db: AsyncSession = Depends(get_db)):
    # db is a ready-to-use async session
    result = await db.execute(select(Appointment).where(Appointment.id == id))
    return result.scalar_one_or_none()
```

---

## 5. Redis Layer — Presence & Session Cache

### `redis_client.py`
```python
import redis.asyncio as aioredis
from config import settings

_redis_client: aioredis.Redis | None = None

async def get_redis() -> aioredis.Redis:
    global _redis_client
    if _redis_client is None:
        _redis_client = await aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis_client

async def close_redis():
    global _redis_client
    if _redis_client:
        await _redis_client.aclose()
        _redis_client = None
```

### Redis Key Reference

Every Redis key follows a strict naming convention:

| Key Pattern | Redis Type | Written By | Read By | TTL |
|-------------|------------|------------|---------|-----|
| `doctor:presence:{doctor_id}` | String (`"ONLINE"`) | WS heartbeat handler | Presence scanner | 15s — auto-expires if heartbeat stops |
| `doctors:online` | Set of `doctor_id` strings | Login + heartbeat | Matching engine | No TTL — manually pruned |
| `appointment:reservation:{appointment_id}` | String (`doctor_id`) | Matching engine on doctor ACCEPT | Payment webhook handler | 300s (5 min) |
| `matching:active:{appointment_id}` | Hash (`index`, `doctors`, `current_doctor`) | Matching engine | Matching engine (self) | No TTL — deleted after match resolves |

### How Each Redis Key Is Used

#### `doctor:presence:{doctor_id}` — Heartbeat String
```python
# WRITE: called every 10 seconds from WS heartbeat handler
await redis.setex(f"doctor:presence:{doctor_id}", 15, "ONLINE")
# ↑ sets key with 15-second TTL. If no heartbeat arrives in 15s, key auto-expires.

# READ: presence scanner checks if doctor is truly online
value = await redis.get(f"doctor:presence:{doctor_id}")
is_online = value == "ONLINE"
```

#### `doctors:online` — Online Doctor Set
```python
# WRITE: add doctor when they go online (login or heartbeat confirms presence)
await redis.sadd("doctors:online", str(doctor_id))

# WRITE: remove doctor when they disconnect or presence expires
await redis.srem("doctors:online", str(doctor_id))

# READ: matching engine fetches all currently online doctor IDs
online_ids_raw = await redis.smembers("doctors:online")
online_ids = [int(uid) for uid in online_ids_raw]
```

#### `appointment:reservation:{appointment_id}` — 5-Minute Reservation Lock
```python
# WRITE: called immediately when a doctor accepts the invitation
await redis.setex(
    f"appointment:reservation:{appointment_id}",
    300,           # 5 minute TTL
    str(doctor_id)
)

# READ: payment webhook reads this to know which doctor to confirm
reserved_doctor_id = await redis.get(f"appointment:reservation:{appointment_id}")

# DELETE: called after payment confirmed to release the lock
await redis.delete(f"appointment:reservation:{appointment_id}")
```

#### `matching:active:{appointment_id}` — Matching Loop State Hash
```python
import json

# WRITE: initialized when matching starts
await redis.hset(f"matching:active:{appointment_id}", mapping={
    "index": 0,
    "doctors": json.dumps([3, 5, 8]),   # Ranked doctor ID list
    "current_doctor": 3
})

# READ: resume loop iteration
index      = int(await redis.hget(f"matching:active:{appointment_id}", "index"))
doctors    = json.loads(await redis.hget(f"matching:active:{appointment_id}", "doctors"))
current_dr = int(await redis.hget(f"matching:active:{appointment_id}", "current_doctor"))

# UPDATE: advance to next doctor after rejection/timeout
await redis.hset(f"matching:active:{appointment_id}", mapping={
    "index": index + 1,
    "current_doctor": doctors[index + 1]
})

# DELETE: cleanup when matching resolves (accepted, expired, or all rejected)
await redis.delete(f"matching:active:{appointment_id}")
```

---

## 6. SQLAlchemy Models

### `models/user.py`
```python
from sqlalchemy import Integer, String, Float, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class User(Base):
    __tablename__ = "users"

    id:         Mapped[int]           = mapped_column(Integer, primary_key=True, index=True)
    name:       Mapped[str]           = mapped_column(String(100), nullable=False)
    email:      Mapped[str]           = mapped_column(String(255), unique=True, index=True, nullable=False)
    password:   Mapped[str]           = mapped_column(String(255), nullable=False)       # bcrypt hash
    role:       Mapped[str]           = mapped_column(String(20), nullable=False)        # "PATIENT" | "DOCTOR"
    specialty:  Mapped[str | None]    = mapped_column(String(100), nullable=True)
    rating:     Mapped[float | None]  = mapped_column(Float, nullable=True)
    created_at: Mapped[DateTime]      = mapped_column(DateTime, server_default=func.now())

    # Relationships
    patient_appointments: Mapped[list["Appointment"]] = relationship(
        "Appointment", foreign_keys="Appointment.patient_id", back_populates="patient"
    )
    doctor_appointments: Mapped[list["Appointment"]] = relationship(
        "Appointment", foreign_keys="Appointment.doctor_id", back_populates="doctor"
    )
```

### `models/appointment.py`
```python
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class Appointment(Base):
    __tablename__ = "appointments"

    id:         Mapped[int]        = mapped_column(Integer, primary_key=True, index=True)
    patient_id: Mapped[int]        = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    doctor_id:  Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id"), nullable=True)
    specialty:  Mapped[str]        = mapped_column(String(100), nullable=False)
    status:     Mapped[str]        = mapped_column(String(30), nullable=False, default="REQUESTED")
    # Status enum: REQUESTED | MATCHING | PAYMENT_PENDING | CONFIRMED | REJECTED | EXPIRED | COMPLETED
    created_at: Mapped[DateTime]   = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[DateTime]   = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    # Relationships
    patient: Mapped["User"] = relationship("User", foreign_keys=[patient_id], back_populates="patient_appointments")
    doctor:  Mapped["User"] = relationship("User", foreign_keys=[doctor_id],  back_populates="doctor_appointments")
    room:    Mapped["ConsultationRoom | None"] = relationship("ConsultationRoom", back_populates="appointment", uselist=False)
```

### `models/consultation_room.py`
```python
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class ConsultationRoom(Base):
    __tablename__ = "consultation_rooms"

    id:             Mapped[int]        = mapped_column(Integer, primary_key=True, index=True)
    appointment_id: Mapped[int]        = mapped_column(Integer, ForeignKey("appointments.id"), unique=True, nullable=False)
    status:         Mapped[str]        = mapped_column(String(20), nullable=False, default="ACTIVE")  # ACTIVE | CLOSED
    created_at:     Mapped[DateTime]   = mapped_column(DateTime, server_default=func.now())
    closed_at:      Mapped[DateTime | None] = mapped_column(DateTime, nullable=True)

    # Relationships
    appointment: Mapped["Appointment"]  = relationship("Appointment", back_populates="room")
    messages:    Mapped[list["Message"]] = relationship("Message", back_populates="room")
    uploads:     Mapped[list["Upload"]]  = relationship("Upload", back_populates="room")
```

### `models/message.py`
```python
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class Message(Base):
    __tablename__ = "messages"

    id:         Mapped[int]      = mapped_column(Integer, primary_key=True, index=True)
    room_id:    Mapped[int]      = mapped_column(Integer, ForeignKey("consultation_rooms.id"), nullable=False, index=True)
    sender_id:  Mapped[int]      = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    content:    Mapped[str]      = mapped_column(String(4000), nullable=False)
    type:       Mapped[str]      = mapped_column(String(10), nullable=False, default="TEXT")  # TEXT | FILE
    created_at: Mapped[DateTime] = mapped_column(DateTime, server_default=func.now())

    room:   Mapped["ConsultationRoom"] = relationship("ConsultationRoom", back_populates="messages")
    sender: Mapped["User"]             = relationship("User")
```

### `models/upload.py`
```python
from sqlalchemy import Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base

class Upload(Base):
    __tablename__ = "uploads"

    id:          Mapped[int]      = mapped_column(Integer, primary_key=True, index=True)
    room_id:     Mapped[int]      = mapped_column(Integer, ForeignKey("consultation_rooms.id"), nullable=False, index=True)
    uploader_id: Mapped[int]      = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    file_name:   Mapped[str]      = mapped_column(String(255), nullable=False)
    file_path:   Mapped[str]      = mapped_column(String(500), nullable=False)
    file_url:    Mapped[str]      = mapped_column(String(500), nullable=False)
    file_size:   Mapped[str]      = mapped_column(String(50), nullable=False)
    created_at:  Mapped[DateTime] = mapped_column(DateTime, server_default=func.now())

    room:     Mapped["ConsultationRoom"] = relationship("ConsultationRoom", back_populates="uploads")
    uploader: Mapped["User"]             = relationship("User")
```

---

## 7. Pydantic Schemas

### `schemas/auth.py`
```python
from pydantic import BaseModel, EmailStr

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    specialty: str | None = None
    rating: float | None = None

    model_config = {"from_attributes": True}

class LoginResponse(BaseModel):
    user: UserOut
    token: str
```

### `schemas/appointment.py`
```python
from pydantic import BaseModel
from datetime import datetime

class AppointmentRequest(BaseModel):
    specialty: str

class AppointmentOut(BaseModel):
    id: int
    patient_id: int
    doctor_id: int | None
    specialty: str
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

class AppointmentCreatedResponse(BaseModel):
    appointment_id: int
    status: str
```

### `schemas/payment.py`
```python
from pydantic import BaseModel
from typing import Literal

class PaymentSessionRequest(BaseModel):
    appointment_id: int

class PaymentSessionResponse(BaseModel):
    payment_url: str

class PaymentWebhookRequest(BaseModel):
    appointment_id: int
    status: Literal["succeeded", "failed"]

class PaymentWebhookResponse(BaseModel):
    status: str
```

### `schemas/message.py`
```python
from pydantic import BaseModel
from datetime import datetime

class MessageOut(BaseModel):
    id: int
    room_id: int
    sender_id: int
    content: str
    type: str
    created_at: datetime

    model_config = {"from_attributes": True}
```

### `schemas/upload.py`
```python
from pydantic import BaseModel

class UploadResponse(BaseModel):
    file_url: str
    file_name: str
    file_size: str
```

---

## 8. WebSocket Gateway

### Connection Manager — `core/websocket_manager.py`

This is the heart of all real-time communication. It maintains an in-memory dictionary of active WebSocket connections keyed by `user_id`, and provides methods to send events to individual users or groups.

```python
from fastapi import WebSocket
from typing import Dict
import json

class ConnectionManager:
    def __init__(self):
        # { user_id: WebSocket }
        self.active_connections: Dict[int, WebSocket] = {}

    async def connect(self, websocket: WebSocket, user_id: int):
        await websocket.accept()
        self.active_connections[user_id] = websocket

    def disconnect(self, user_id: int):
        self.active_connections.pop(user_id, None)

    def is_connected(self, user_id: int) -> bool:
        return user_id in self.active_connections

    async def send_to_user(self, user_id: int, event_type: str, payload: dict):
        """Send a typed event to a specific user by their ID."""
        ws = self.active_connections.get(user_id)
        if ws:
            try:
                await ws.send_text(json.dumps({"type": event_type, "payload": payload}))
            except Exception:
                self.disconnect(user_id)

    async def send_to_room(self, user_ids: list[int], event_type: str, payload: dict):
        """Broadcast a typed event to a list of user IDs (e.g., all room participants)."""
        for uid in user_ids:
            await self.send_to_user(uid, event_type, payload)

# Singleton instance — imported by all services and routers
manager = ConnectionManager()
```

### WebSocket Endpoint — `routers/websocket.py`

```python
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query
from core.websocket_manager import manager
from core.dependencies import get_current_user_ws, get_redis, get_db
from services.presence_service import handle_heartbeat, remove_doctor_from_pool
from services.matching_service import handle_invitation_response
import json

router = APIRouter()

@router.websocket("/ws/{user_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    user_id: int,
    token: str = Query(...),            # JWT passed as query param: ws://...?token=xxx
    db=Depends(get_db),
    redis=Depends(get_redis),
):
    # 1. Authenticate the connection
    user = await get_current_user_ws(token, db)
    if not user or user.id != user_id:
        await websocket.close(code=4001, reason="Unauthorized")
        return

    # 2. Register connection
    await manager.connect(websocket, user_id)

    try:
        while True:
            # 3. Listen for incoming messages from the client
            raw = await websocket.receive_text()
            event = json.loads(raw)
            event_type = event.get("type")
            payload    = event.get("payload", {})

            # 4. Route incoming events to the appropriate handler
            if event_type == "HEARTBEAT":
                # Doctor keeps themselves marked online in Redis
                await handle_heartbeat(redis, user_id)

            elif event_type == "INVITATION_RESPONSE":
                # Doctor accepted or rejected a matching invitation
                await handle_invitation_response(
                    redis=redis,
                    db=db,
                    doctor_id=user_id,
                    appointment_id=payload["appointment_id"],
                    response=payload["response"],   # "ACCEPT" | "REJECT"
                )

            elif event_type == "CHAT_MESSAGE":
                # Either party sends a chat message in an active room
                await handle_chat_message(
                    db=db,
                    sender_id=user_id,
                    room_id=payload["room_id"],
                    content=payload["message"],
                )

    except WebSocketDisconnect:
        # 5. Clean up on disconnect
        manager.disconnect(user_id)
        if user.role == "DOCTOR":
            await remove_doctor_from_pool(redis, user_id)
```

### WebSocket Event Envelope (Standard JSON Format)

All events — both incoming from clients and outgoing from the server — use this exact envelope:

```json
{
  "type": "EVENT_TYPE_STRING",
  "payload": { }
}
```

### Complete WebSocket Event Reference

#### Incoming (Client → Server)

| Event Type | Sender | Payload Fields | Handler |
|------------|--------|----------------|---------|
| `HEARTBEAT` | Doctor | _(empty)_ | `presence_service.handle_heartbeat()` |
| `INVITATION_RESPONSE` | Doctor | `appointment_id`, `response` (`"ACCEPT"` \| `"REJECT"`) | `matching_service.handle_invitation_response()` |
| `CHAT_MESSAGE` | Patient or Doctor | `room_id`, `message`, `sender_id`, `sender_role` | `room_service.handle_chat_message()` |

#### Outgoing (Server → Client)

| Event Type | Recipient | Payload Fields | Triggered By |
|------------|-----------|----------------|--------------|
| `APPOINTMENT_INVITATION` | Doctor | `appointment_id`, `patient_name`, `specialty`, `timeout_seconds` | Matching engine |
| `MATCHING_UPDATE` | Patient | `status` (`"MATCHING"`, `"INVITATION_SENT"`, `"PAYMENT_PENDING"`) | Matching engine |
| `CONSULTATION_STARTED` | Patient & Doctor | `room_id`, `appointment_id`, `patient_name`, `doctor_name` | Payment webhook handler |
| `CHAT_MESSAGE` | Patient & Doctor | `room_id`, `message`, `sender_id`, `sender_role`, `created_at` | Chat handler |
| `FILE_UPLOADED` | Patient & Doctor | `room_id`, `file_url`, `file_name`, `uploader_id` | Upload endpoint |
| `CONSULTATION_ENDED` | Patient & Doctor | `room_id`, `appointment_id` | Room close endpoint |
| `MATCHING_EXPIRED` | Patient | `appointment_id`, `reason` | Matching engine |
| `PAYMENT_EXPIRED` | Patient | `appointment_id` | Redis TTL expiry handler |

---

## 9. REST API Endpoints

### How the Frontend Calls Each Endpoint

Every HTTP request from the frontend must include:
```
Authorization: Bearer <jwt_token>
Content-Type: application/json
```

---

### 9.1 Auth — `routers/auth.py`

#### `POST /auth/login`

**Purpose**: Authenticate user, return profile + JWT. For doctors, also register them in Redis as online.

**Frontend calls this when**: User submits the login form on `/login`.

**Request:**
```json
{ "email": "doctor@tahur.com", "password": "123456" }
```

**Internal flow:**
```
1. Query DB: SELECT * FROM users WHERE email = ?
2. Verify bcrypt password hash
3. Create JWT: encode { sub: user.id, role: user.role, exp: now + 24h }
4. If role == DOCTOR:
     Redis: SADD doctors:online {user.id}
     Redis: SETEX doctor:presence:{user.id} 15 "ONLINE"
5. Return user profile + token
```

**Response:**
```json
{
  "user": {
    "id": 2,
    "name": "د. محمد الأحمدي",
    "email": "doctor@tahur.com",
    "role": "DOCTOR",
    "specialty": "Cardiology",
    "rating": 4.8
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Implementation:**
```python
@router.post("/auth/login", response_model=LoginResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
):
    user = await auth_service.authenticate_user(db, body.email, body.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = security.create_access_token({"sub": str(user.id), "role": user.role})

    if user.role == "DOCTOR":
        await presence_service.register_doctor_online(redis, user.id)

    return LoginResponse(user=UserOut.model_validate(user), token=token)
```

---

#### `GET /auth/me`

**Purpose**: Return the currently authenticated user's profile.

**Frontend calls this when**: App initializes and needs to restore session from stored JWT.

**Internal flow:**
```
1. Decode JWT from Authorization header
2. Query DB: SELECT * FROM users WHERE id = {sub}
3. Return user profile
```

**Response:** Same `UserOut` schema as login.

---

### 9.2 Appointments — `routers/appointments.py`

#### `POST /appointments/request`

**Purpose**: Patient creates a new consultation request and triggers the matching engine.

**Frontend calls this when**: Patient clicks "Request Immediate Consultation" on `/patient/request`.

**Request:**
```json
{ "specialty": "Cardiology" }
```

**Internal flow:**
```
1. Authenticate patient (JWT)
2. DB INSERT: appointments { patient_id, specialty, status="REQUESTED" }
3. DB COMMIT → get appointment.id
4. Launch matching engine as background task (asyncio.create_task)
   — Does NOT block the HTTP response
5. Return immediately with appointment_id and status
```

**Response:**
```json
{ "appointment_id": 123, "status": "REQUESTED" }
```

**Implementation:**
```python
@router.post("/appointments/request", response_model=AppointmentCreatedResponse)
async def request_appointment(
    body: AppointmentRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
    background_tasks: BackgroundTasks = BackgroundTasks(),
):
    if current_user.role != "PATIENT":
        raise HTTPException(status_code=403, detail="Only patients can request appointments")

    appointment = Appointment(
        patient_id=current_user.id,
        specialty=body.specialty,
        status="REQUESTED",
    )
    db.add(appointment)
    await db.flush()   # Gets ID without full commit
    appointment_id = appointment.id
    await db.commit()

    # Fire and forget — matching runs in background
    asyncio.create_task(
        matching_service.run_matching_loop(
            db=AsyncSessionLocal(),   # Fresh session for background task
            redis=redis,
            appointment_id=appointment_id,
            patient_id=current_user.id,
            specialty=body.specialty,
        )
    )

    return AppointmentCreatedResponse(appointment_id=appointment_id, status="REQUESTED")
```

---

#### `GET /appointments/{id}`

**Purpose**: Fetch current state of an appointment.

**Frontend calls this when**: Polling fallback if WebSocket event is missed, or on page load to restore state.

**Internal flow:**
```
1. Authenticate user
2. DB SELECT: appointments WHERE id = {id}
3. Verify caller is patient_id or doctor_id of the appointment
4. Return appointment record
```

**Response:**
```json
{
  "id": 123,
  "patient_id": 1,
  "doctor_id": 2,
  "specialty": "Cardiology",
  "status": "CONFIRMED",
  "created_at": "2026-05-24T10:30:00",
  "updated_at": "2026-05-24T10:32:15"
}
```

---

### 9.3 Payments — `routers/payments.py`

#### `POST /payments/create-session`

**Purpose**: Create a simulated Stripe checkout session for a `PAYMENT_PENDING` appointment.

**Frontend calls this when**: Patient lands on `/patient/payment` and needs to render the checkout.

**Request:**
```json
{ "appointment_id": 123 }
```

**Internal flow:**
```
1. Authenticate patient
2. DB SELECT: appointments WHERE id = 123
3. Verify status == "PAYMENT_PENDING" (reject otherwise)
4. Verify appointment.patient_id == current_user.id
5. Generate fake checkout URL: "/fake-checkout/{appointment_id}"
6. Return URL
```

**Response:**
```json
{ "payment_url": "/fake-checkout/123" }
```

---

#### `POST /webhooks/payment`

**Purpose**: Simulate the Stripe payment webhook. This is the most consequential endpoint — it transitions the appointment to `CONFIRMED` and creates the consultation room.

**Frontend calls this when**: Patient clicks "Confirm Sandbox Payment" on the checkout page.

**Request:**
```json
{ "appointment_id": 123, "status": "succeeded" }
```

**Internal flow (success path):**
```
1. Redis GET appointment:reservation:{appointment_id}
   → doctor_id = "2"
   → If key missing: return 410 Gone (reservation expired)

2. DB UPDATE: appointments SET status="CONFIRMED", doctor_id={doctor_id} WHERE id=123

3. DB INSERT: consultation_rooms { appointment_id=123, status="ACTIVE" }
   → Get room.id

4. Redis DELETE appointment:reservation:{appointment_id}
   → Release the lock

5. Redis DELETE matching:active:{appointment_id}
   → Cleanup matching state (if still present)

6. WS → Patient: CONSULTATION_STARTED { room_id, appointment_id, doctor_name, patient_name }
7. WS → Doctor: CONSULTATION_STARTED { room_id, appointment_id, doctor_name, patient_name }

8. Return { "status": "processed" }
```

**Internal flow (failure path `status: "failed"`):**
```
1. DB UPDATE: appointments SET status="REJECTED"
2. Redis DELETE appointment:reservation:{appointment_id}
3. WS → Patient: PAYMENT_EXPIRED { appointment_id }
4. Return { "status": "processed" }
```

**Implementation:**
```python
@router.post("/webhooks/payment", response_model=PaymentWebhookResponse)
async def payment_webhook(
    body: PaymentWebhookRequest,
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
):
    return await payment_service.process_payment_webhook(db, redis, body)
```

---

### 9.4 File Uploads — `routers/uploads.py`

#### `POST /uploads`

**Purpose**: Accept a file, persist it to local storage, record metadata in DB, and broadcast file notification to all room participants.

**Frontend calls this when**: User clicks the paperclip/upload button in the consultation room and selects a file.

**Request:** `multipart/form-data`
- `file`: binary file content
- `room_id`: integer

**Internal flow:**
```
1. Authenticate user (patient or doctor)
2. DB SELECT: consultation_rooms WHERE id = {room_id} AND status = "ACTIVE"
   → 404 if not found or closed
3. Validate file size (< MAX_FILE_SIZE_MB)
4. Generate unique filename: {uuid4}-{original_name}
5. Write file to disk: UPLOAD_DIR/{filename}   (aiofiles async write)
6. DB INSERT: uploads { room_id, uploader_id, file_name, file_path, file_url, file_size }
7. DB INSERT: messages { room_id, sender_id, content=file_url, type="FILE" }
8. Fetch room participants: patient_id and doctor_id from appointment
9. WS → Both participants: FILE_UPLOADED { room_id, file_url, file_name, uploader_id }
10. Return { file_url, file_name, file_size }
```

**Response:**
```json
{
  "file_url": "/uploads/a3f9b2c1-x_ray_report.png",
  "file_name": "x_ray_report.png",
  "file_size": "245.3 KB"
}
```

**Implementation:**
```python
@router.post("/uploads", response_model=UploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    room_id: int = Form(...),
    db: AsyncSession = Depends(get_db),
    redis: aioredis.Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
):
    return await upload_service.process_upload(db, redis, file, room_id, current_user.id)
```

---

### 9.5 Consultation Room Close

#### `POST /rooms/{room_id}/close`

**Purpose**: Either party (doctor or patient) ends the consultation.

**Frontend calls this when**: Doctor clicks "End Consultation" or patient closes the room.

**Internal flow:**
```
1. Authenticate user
2. DB SELECT: consultation_rooms WHERE id = {room_id}
3. Verify caller is a participant (patient_id or doctor_id of the appointment)
4. DB UPDATE: consultation_rooms SET status="CLOSED", closed_at=NOW()
5. DB UPDATE: appointments SET status="COMPLETED"
6. WS → Both participants: CONSULTATION_ENDED { room_id, appointment_id }
7. Return { "status": "closed" }
```

---

## 10. Matching Engine — Core Service

### `services/matching_service.py`

This is the most complex service. It runs as an `asyncio` background task and drives the sequential doctor invitation loop. It is stateful via Redis and communicates results via WebSocket.

```
Full Matching Flow:

POST /appointments/request received
    │
    ▼
1. Update appointment status: REQUESTED → MATCHING (DB)
2. Read doctors:online from Redis → list of online doctor IDs
3. Query DB: get User records for those IDs, filter by matching specialty
4. Rank doctors by: rating DESC, then id ASC (stable tie-break)
5. If no doctors available:
     → DB UPDATE status = "EXPIRED"
     → WS → Patient: MATCHING_EXPIRED { reason: "NO_DOCTORS_AVAILABLE" }
     → RETURN

6. Store ranked list in Redis: matching:active:{appointment_id}
     { index: 0, doctors: "[3, 5, 8]", current_doctor: 3 }

7. WS → Patient: MATCHING_UPDATE { status: "MATCHING" }

── BEGIN LOOP ──────────────────────────────────────────
For each doctor in ranked list:

  a. Read current doctor ID from matching:active hash
  b. WS → Doctor: APPOINTMENT_INVITATION {
         appointment_id, patient_name, specialty, timeout_seconds: 20
     }
  c. WS → Patient: MATCHING_UPDATE { status: "INVITATION_SENT" }

  d. Wait for response using asyncio.Event (max 20 seconds):
     - If ACCEPT received before timeout:
         → Redis SETEX appointment:reservation:{id} 300 {doctor_id}
         → DB UPDATE appointment: status = "PAYMENT_PENDING", doctor_id = {doctor_id}
         → Redis HSET matching:active:{id} status "WAITING_PAYMENT"
         → WS → Patient: MATCHING_UPDATE { status: "PAYMENT_PENDING" }
         → EXIT LOOP (success)

     - If REJECT received or 20s timeout elapses:
         → Advance index in Redis: matching:active hash index += 1
         → If more doctors remain: continue loop (next iteration)
         → If no more doctors:
             → DB UPDATE appointment: status = "EXPIRED"
             → WS → Patient: MATCHING_EXPIRED { reason: "ALL_DOCTORS_REJECTED" }
             → EXIT LOOP (failure)

── END LOOP ────────────────────────────────────────────

8. Redis DELETE matching:active:{appointment_id}  (cleanup)
```

### Implementation Sketch

```python
import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
import redis.asyncio as aioredis

# Shared dict: { appointment_id: asyncio.Event }
# Used to signal the waiting loop when a WS response arrives
_invitation_events: dict[int, asyncio.Event] = {}
_invitation_responses: dict[int, str] = {}   # "ACCEPT" | "REJECT"

async def run_matching_loop(
    db: AsyncSession,
    redis: aioredis.Redis,
    appointment_id: int,
    patient_id: int,
    specialty: str,
):
    # Step 1: Transition to MATCHING
    await _update_appointment_status(db, appointment_id, "MATCHING")

    # Step 2: Fetch and rank online doctors
    online_ids = [int(uid) for uid in await redis.smembers("doctors:online")]
    doctors = await _get_ranked_doctors(db, online_ids, specialty)

    if not doctors:
        await _update_appointment_status(db, appointment_id, "EXPIRED")
        await manager.send_to_user(patient_id, "MATCHING_EXPIRED", {
            "appointment_id": appointment_id,
            "reason": "NO_DOCTORS_AVAILABLE"
        })
        return

    # Step 3: Persist loop state to Redis
    doctor_ids = [d.id for d in doctors]
    await redis.hset(f"matching:active:{appointment_id}", mapping={
        "index": 0,
        "doctors": json.dumps(doctor_ids),
        "current_doctor": doctor_ids[0],
    })

    await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "MATCHING"})

    patient = await db.get(User, patient_id)

    # Step 4: Sequential invitation loop
    for i, doctor in enumerate(doctors):
        # Update current doctor in Redis
        await redis.hset(f"matching:active:{appointment_id}", mapping={
            "index": i,
            "current_doctor": doctor.id,
        })

        # Set up event for this invitation
        event = asyncio.Event()
        _invitation_events[appointment_id] = event

        # Send invitation to doctor
        await manager.send_to_user(doctor.id, "APPOINTMENT_INVITATION", {
            "appointment_id": appointment_id,
            "patient_name": patient.name,
            "specialty": specialty,
            "timeout_seconds": 20,
        })
        await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "INVITATION_SENT"})

        # Wait up to 20 seconds for a response
        try:
            await asyncio.wait_for(event.wait(), timeout=20.0)
            response = _invitation_responses.pop(appointment_id, "REJECT")
        except asyncio.TimeoutError:
            response = "REJECT"
        finally:
            _invitation_events.pop(appointment_id, None)

        if response == "ACCEPT":
            # Reserve the doctor and transition to PAYMENT_PENDING
            await redis.setex(
                f"appointment:reservation:{appointment_id}", 300, str(doctor.id)
            )
            await _update_appointment_status(db, appointment_id, "PAYMENT_PENDING", doctor_id=doctor.id)
            await manager.send_to_user(patient_id, "MATCHING_UPDATE", {"status": "PAYMENT_PENDING"})
            await redis.delete(f"matching:active:{appointment_id}")
            return  # Success — exit loop

        # REJECT or timeout: try next doctor
    
    # All doctors exhausted
    await _update_appointment_status(db, appointment_id, "EXPIRED")
    await manager.send_to_user(patient_id, "MATCHING_EXPIRED", {
        "appointment_id": appointment_id,
        "reason": "ALL_DOCTORS_REJECTED",
    })
    await redis.delete(f"matching:active:{appointment_id}")


async def handle_invitation_response(
    redis: aioredis.Redis,
    db: AsyncSession,
    doctor_id: int,
    appointment_id: int,
    response: str,   # "ACCEPT" | "REJECT"
):
    """Called by the WebSocket router when a doctor sends INVITATION_RESPONSE."""
    event = _invitation_events.get(appointment_id)
    if event:
        _invitation_responses[appointment_id] = response
        event.set()   # Unblocks the waiting run_matching_loop coroutine
```

---

## 11. Payment Simulation Service

### `services/payment_service.py`

```python
async def process_payment_webhook(
    db: AsyncSession,
    redis: aioredis.Redis,
    body: PaymentWebhookRequest,
) -> PaymentWebhookResponse:
    appointment_id = body.appointment_id

    if body.status == "succeeded":
        # 1. Read reservation from Redis
        reserved_doctor_id_str = await redis.get(f"appointment:reservation:{appointment_id}")
        if not reserved_doctor_id_str:
            raise HTTPException(status_code=410, detail="Reservation expired")
        doctor_id = int(reserved_doctor_id_str)

        # 2. Confirm appointment in DB
        appointment = await db.get(Appointment, appointment_id)
        appointment.status = "CONFIRMED"
        appointment.doctor_id = doctor_id

        # 3. Create consultation room in DB
        room = ConsultationRoom(appointment_id=appointment_id, status="ACTIVE")
        db.add(room)
        await db.flush()
        room_id = room.id
        await db.commit()

        # 4. Release Redis locks
        await redis.delete(f"appointment:reservation:{appointment_id}")
        await redis.delete(f"matching:active:{appointment_id}")

        # 5. Fetch names for notification
        doctor = await db.get(User, doctor_id)
        patient = await db.get(User, appointment.patient_id)

        # 6. Notify both parties via WebSocket
        payload = {
            "room_id": room_id,
            "appointment_id": appointment_id,
            "patient_name": patient.name,
            "doctor_name": doctor.name,
        }
        await manager.send_to_user(appointment.patient_id, "CONSULTATION_STARTED", payload)
        await manager.send_to_user(doctor_id, "CONSULTATION_STARTED", payload)

    else:
        # Payment failed
        appointment = await db.get(Appointment, appointment_id)
        appointment.status = "REJECTED"
        await db.commit()
        await redis.delete(f"appointment:reservation:{appointment_id}")
        await manager.send_to_user(
            appointment.patient_id, "PAYMENT_EXPIRED", {"appointment_id": appointment_id}
        )

    return PaymentWebhookResponse(status="processed")
```

---

## 12. File Upload Service

### `services/upload_service.py`

```python
import uuid, aiofiles
from pathlib import Path
from config import settings

async def process_upload(
    db: AsyncSession,
    redis: aioredis.Redis,
    file: UploadFile,
    room_id: int,
    uploader_id: int,
) -> UploadResponse:
    # 1. Validate room
    room = await db.get(ConsultationRoom, room_id)
    if not room or room.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="Room not found or closed")

    # 2. Validate file size
    content = await file.read()
    size_mb = len(content) / (1024 * 1024)
    if size_mb > settings.MAX_FILE_SIZE_MB:
        raise HTTPException(status_code=413, detail="File too large")

    # 3. Save file to disk
    unique_name = f"{uuid.uuid4()}-{file.filename}"
    file_path   = Path(settings.UPLOAD_DIR) / unique_name
    async with aiofiles.open(file_path, "wb") as f:
        await f.write(content)
    file_url  = f"/uploads/{unique_name}"
    file_size = f"{len(content) / 1024:.1f} KB"

    # 4. Persist metadata to DB
    upload_record = Upload(
        room_id=room_id, uploader_id=uploader_id,
        file_name=file.filename, file_path=str(file_path),
        file_url=file_url, file_size=file_size,
    )
    db.add(upload_record)

    # 5. Also insert as a FILE message in the messages table
    message_record = Message(
        room_id=room_id, sender_id=uploader_id,
        content=file_url, type="FILE"
    )
    db.add(message_record)
    await db.commit()

    # 6. Notify room participants via WebSocket
    appointment = room.appointment
    participant_ids = [appointment.patient_id, appointment.doctor_id]
    await manager.send_to_room(participant_ids, "FILE_UPLOADED", {
        "room_id": room_id,
        "file_url": file_url,
        "file_name": file.filename,
        "uploader_id": uploader_id,
    })

    return UploadResponse(file_url=file_url, file_name=file.filename, file_size=file_size)
```

---

## 13. Frontend ↔ Backend Interaction Map

This section documents the complete lifecycle of every interaction: which frontend action triggers it, what the backend does step by step, what Redis operations occur, and what the DB state becomes.

---

### Interaction 1 — User Login

```
TRIGGER: Patient or Doctor submits login form on /login

Frontend:
  POST /auth/login  { email, password }
  ← { user, token }
  Store token in localStorage + Zustand
  Open WebSocket: ws://localhost:8000/ws/{user.id}?token={token}
  Role-based redirect:
    PATIENT → /patient/request
    DOCTOR  → /doctor/dashboard

Backend (login):
  1. DB: SELECT user WHERE email = ?
  2. Verify bcrypt hash
  3. Create JWT (24h expiry)
  4. If DOCTOR:
       Redis: SADD doctors:online {user.id}
       Redis: SETEX doctor:presence:{user.id} 15 "ONLINE"
  5. Return { user, token }

Backend (WebSocket connection):
  1. Verify JWT from query param
  2. Register WebSocket in ConnectionManager.active_connections[user_id]
  3. Enter listen loop
```

---

### Interaction 2 — Doctor Heartbeat

```
TRIGGER: Doctor sets status to "Online" in /doctor/dashboard

Frontend:
  Every 10 seconds:
    WS SEND → { "type": "HEARTBEAT" }

Backend:
  1. Receive HEARTBEAT event
  2. Call presence_service.handle_heartbeat(redis, user_id)
     Redis: SETEX doctor:presence:{user_id} 15 "ONLINE"   ← resets TTL
     Redis: SADD doctors:online {user_id}                  ← ensure membership

Doctor goes OFFLINE (toggle off or browser closes):
  Frontend:
    Stop heartbeat interval
    WS close (WebSocketDisconnect)

  Backend:
    Catch WebSocketDisconnect
    manager.disconnect(user_id)
    presence_service.remove_doctor_from_pool(redis, user_id)
      → Redis: SREM doctors:online {user_id}
      → Redis: DEL doctor:presence:{user_id}
```

---

### Interaction 3 — Patient Requests Consultation

```
TRIGGER: Patient selects specialty and clicks "Request Consultation"

Frontend:
  POST /appointments/request  { "specialty": "Cardiology" }
  ← { appointment_id: 123, status: "REQUESTED" }
  Navigate to /patient/waiting
  Already listening on WebSocket for MATCHING_UPDATE events

Backend:
  1. DB INSERT appointments { patient_id, specialty, status="REQUESTED" }
  2. asyncio.create_task(run_matching_loop(...))  ← non-blocking
  3. Return { appointment_id: 123, status: "REQUESTED" }

  Background task (run_matching_loop):
  4.  DB UPDATE appointments SET status="MATCHING"
  5.  Redis: SMEMBERS doctors:online → [2, 7, 9]
  6.  DB: SELECT users WHERE id IN (2,7,9) AND specialty="Cardiology"
  7.  Rank by rating DESC
  8.  Redis: HSET matching:active:123 { index:0, doctors:"[2]", current_doctor:2 }
  9.  WS → Patient(1): MATCHING_UPDATE { status:"MATCHING" }

Frontend (waiting page):
  Receives MATCHING_UPDATE { status:"MATCHING" }
  → Update progress stepper UI
```

---

### Interaction 4 — Doctor Receives & Responds to Invitation

```
TRIGGER: Matching engine reaches doctor in loop

Backend → Doctor (WS):
  APPOINTMENT_INVITATION {
    appointment_id: 123,
    patient_name: "أحمد منصور",
    specialty: "Cardiology",
    timeout_seconds: 20
  }

Frontend (Doctor):
  Receives APPOINTMENT_INVITATION
  Stores in Zustand pendingInvitation
  Navigate to /doctor/invitation
  Start 20-second countdown UI

  IF DOCTOR ACCEPTS (clicks "Accept"):
    WS SEND → { type:"INVITATION_RESPONSE",
                payload:{ appointment_id:123, response:"ACCEPT" } }

  IF DOCTOR DECLINES (clicks "Reject"):
    WS SEND → { type:"INVITATION_RESPONSE",
                payload:{ appointment_id:123, response:"REJECT" } }

  IF COUNTDOWN REACHES 0:
    No WS send (silent timeout — backend times out automatically)

Backend (on ACCEPT):
  1. handle_invitation_response sets event → run_matching_loop unblocks
  2. Redis: SETEX appointment:reservation:123 300 "2"   ← doctor locked in for 5 min
  3. DB UPDATE appointments SET status="PAYMENT_PENDING", doctor_id=2
  4. WS → Patient(1): MATCHING_UPDATE { status:"PAYMENT_PENDING" }
  5. Redis: HSET matching:active:123 status "WAITING_PAYMENT"

Backend (on REJECT or timeout):
  1. Advance loop index in Redis
  2. Invite next doctor (if any)
  3. If no more doctors:
       DB UPDATE status="EXPIRED"
       WS → Patient: MATCHING_EXPIRED { reason:"ALL_DOCTORS_REJECTED" }

Frontend (Doctor, on ACCEPT):
  Shows toast "تم قبول الطلب"
  Wait for CONSULTATION_STARTED event (arrives after payment)

Frontend (Patient):
  Receives MATCHING_UPDATE { status:"PAYMENT_PENDING" }
  Navigate to /patient/payment
```

---

### Interaction 5 — Patient Pays & Room Activates

```
TRIGGER: Patient lands on /patient/payment, clicks "Confirm Sandbox Payment"

Frontend:
  Step 1 — Create session:
    POST /payments/create-session  { appointment_id: 123 }
    ← { payment_url: "/fake-checkout/123" }

  Step 2 — Confirm payment (after clicking button):
    POST /webhooks/payment  { appointment_id: 123, status: "succeeded" }
    Show "Processing..." spinner (1.5s)
    Wait for CONSULTATION_STARTED via WebSocket

Backend (/webhooks/payment handler):
  1. Redis GET appointment:reservation:123  → "2"   ← doctor_id
  2. DB UPDATE appointments SET status="CONFIRMED", doctor_id=2
  3. DB INSERT consultation_rooms { appointment_id:123, status:"ACTIVE" }
     → room_id = 5
  4. Redis DEL appointment:reservation:123
  5. Redis DEL matching:active:123
  6. WS → Patient(1): CONSULTATION_STARTED {
         room_id:5, appointment_id:123,
         patient_name:"أحمد منصور", doctor_name:"د. محمد الأحمدي"
     }
  7. WS → Doctor(2): CONSULTATION_STARTED { ...same payload... }

Frontend (Patient):
  Receives CONSULTATION_STARTED
  Stores activeRoom in Zustand
  Navigate to /patient/consultation/5

Frontend (Doctor):
  Receives CONSULTATION_STARTED
  Navigate to /doctor/consultation/5
```

---

### Interaction 6 — Real-Time Chat in Consultation Room

```
TRIGGER: Either party types a message and clicks Send

Frontend (Patient sends message):
  WS SEND → {
    "type": "CHAT_MESSAGE",
    "payload": {
      "room_id": 5,
      "message": "أشعر بضيق في الصدر",
      "sender_id": 1,
      "sender_role": "PATIENT"
    }
  }

Backend:
  1. Receive CHAT_MESSAGE event in WS router
  2. Call room_service.handle_chat_message(db, sender_id=1, room_id=5, content="...")
     a. DB INSERT messages { room_id:5, sender_id:1, content:"أشعر بضيق في الصدر", type:"TEXT" }
     b. Fetch room → appointment → get patient_id(1) and doctor_id(2)
     c. WS → Patient(1): CHAT_MESSAGE { room_id:5, message:"...", sender_id:1, sender_role:"PATIENT", created_at:"..." }
     d. WS → Doctor(2): CHAT_MESSAGE { ...same... }

Frontend (both sides):
  Receive CHAT_MESSAGE
  Append to chatMessages in Zustand
  Render new bubble in chat panel
  Auto-scroll to bottom
```

---

### Interaction 7 — File Upload in Room

```
TRIGGER: User selects a file using upload button in consultation room

Frontend:
  User picks file via <input type="file">
  POST /uploads  (multipart/form-data)
    file: <binary>
    room_id: 5
  ← { file_url: "/uploads/abc-report.png", file_name: "report.png", file_size: "245 KB" }

Backend:
  1. Validate room is ACTIVE
  2. Read file bytes, check size limit
  3. Write to disk: ./uploads/abc-report.png
  4. DB INSERT uploads { room_id:5, uploader_id:1, file_name, file_path, file_url, file_size }
  5. DB INSERT messages { room_id:5, sender_id:1, content:"/uploads/abc-...", type:"FILE" }
  6. WS → Patient(1): FILE_UPLOADED { room_id:5, file_url, file_name, uploader_id:1 }
  7. WS → Doctor(2): FILE_UPLOADED { ...same... }

Frontend (both sides):
  Receive FILE_UPLOADED
  Append to uploadedFiles in Zustand
  Render file card in chat and in the files panel
```

---

### Interaction 8 — End Consultation

```
TRIGGER: Doctor clicks "End Consultation" and confirms the dialog

Frontend (Doctor):
  POST /rooms/5/close

Backend:
  1. DB UPDATE consultation_rooms SET status="CLOSED", closed_at=NOW() WHERE id=5
  2. DB UPDATE appointments SET status="COMPLETED" WHERE id=123
  3. WS → Patient(1): CONSULTATION_ENDED { room_id:5, appointment_id:123 }
  4. WS → Doctor(2): CONSULTATION_ENDED { room_id:5, appointment_id:123 }

Frontend (both sides):
  Receive CONSULTATION_ENDED
  Show "انتهت الاستشارة" toast
  Patient → /patient/request (back to home)
  Doctor  → /doctor/dashboard
```

---

## 14. Failure Modes & Resiliency

### Scenario A — Doctor Invitation Timeout (20s)

```
Cause: Doctor doesn't respond within 20 seconds

Backend:
  asyncio.wait_for(event.wait(), timeout=20.0) raises TimeoutError
  → response = "REJECT" (treated as implicit rejection)
  → Advance matching loop to next doctor
  → If no more doctors: EXPIRED

No DB change for the timeout itself — only if loop exhausts all doctors.
No Redis changes except advancing the matching:active hash index.
```

### Scenario B — Payment Reservation Expires (5 min Redis TTL)

```
Cause: Patient abandons payment page, Redis key auto-expires after 300s

Problem: There is no native Redis key-expiry webhook in this setup.
Solution: Implement a background scanner in FastAPI lifespan.

# main.py lifespan scanner
async def payment_expiry_scanner():
    while True:
        await asyncio.sleep(30)   # Check every 30 seconds
        # Find PAYMENT_PENDING appointments where reservation key is gone
        pending = await db.execute(
            select(Appointment).where(Appointment.status == "PAYMENT_PENDING")
        )
        for appt in pending.scalars():
            key_exists = await redis.exists(f"appointment:reservation:{appt.id}")
            if not key_exists:
                appt.status = "REJECTED"
                await db.commit()
                await manager.send_to_user(appt.patient_id, "PAYMENT_EXPIRED", {
                    "appointment_id": appt.id
                })
```

### Scenario C — WebSocket Disconnection

```
Doctor disconnects mid-consultation:
  Backend catches WebSocketDisconnect
  manager.disconnect(doctor_id)
  presence_service.remove_doctor_from_pool(redis, doctor_id)
  The consultation room stays ACTIVE (doctor can reconnect)

Patient disconnects mid-consultation:
  Same disconnect handling
  Room stays ACTIVE

Client reconnect strategy (Frontend):
  On WebSocket close event:
    Attempt reconnect with exponential backoff:
      attempt 1: wait 1s
      attempt 2: wait 2s
      attempt 3: wait 4s
      attempt 4: wait 8s
      ... cap at 30s
    On reconnect success:
      Re-fetch room state via GET /appointments/{id}
      Re-subscribe to WebSocket
      WS SEND status re-sync event
```

### Scenario D — No Doctors Available

```
Cause: doctors:online set is empty, or no doctors match the requested specialty

Backend (in run_matching_loop):
  online_ids = await redis.smembers("doctors:online")  → empty set
  # OR: DB query returns 0 matching doctors

  await _update_appointment_status(db, appointment_id, "EXPIRED")
  await manager.send_to_user(patient_id, "MATCHING_EXPIRED", {
      "appointment_id": appointment_id,
      "reason": "NO_DOCTORS_AVAILABLE"
  })

Frontend:
  Receives MATCHING_EXPIRED
  Show error state on /patient/waiting
  Offer "Retry" and "Change Specialty" buttons
```

---

## 15. CORS & Middleware

### `main.py` — App Factory

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from database import init_db
from redis_client import close_redis
from routers import auth, appointments, payments, uploads, websocket
import asyncio

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await init_db()
    asyncio.create_task(payment_expiry_scanner())
    yield
    # Shutdown
    await close_redis()

app = FastAPI(title="Tahur API", version="1.0.0", lifespan=lifespan)

# CORS — allow React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files as static assets
app.mount("/uploads", StaticFiles(directory="./uploads"), name="uploads")

# Register routers
app.include_router(auth.router,         prefix="",          tags=["Auth"])
app.include_router(appointments.router, prefix="",          tags=["Appointments"])
app.include_router(payments.router,     prefix="",          tags=["Payments"])
app.include_router(uploads.router,      prefix="",          tags=["Uploads"])
app.include_router(websocket.router,    prefix="",          tags=["WebSocket"])
```

### JWT Dependency — `core/dependencies.py`

```python
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from core.security import decode_access_token
from sqlalchemy.ext.asyncio import AsyncSession

bearer_scheme = HTTPBearer()

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    token = credentials.credentials
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = await db.get(User, int(payload["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user

async def get_current_user_ws(token: str, db: AsyncSession) -> User | None:
    """WebSocket variant — does not use HTTPBearer, reads token from query param."""
    payload = decode_access_token(token)
    if not payload:
        return None
    return await db.get(User, int(payload["sub"]))
```

### JWT Utilities — `core/security.py`

```python
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
from config import settings

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode["exp"] = expire
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)

def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None
```

### Running the Server
you will create docker files for fastapi and create a docker-compose to backend, redis and any service that need to run with backend 
```bash
# run docker compose 
docker-compose up -d


WebSocket URL for frontend:
```
ws://localhost:8000/ws/{user_id}?token={jwt_token}
```
