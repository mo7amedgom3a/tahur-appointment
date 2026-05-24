from enum import Enum

class UserRole(str, Enum):
    PATIENT = "PATIENT"
    DOCTOR = "DOCTOR"

class AppointmentStatus(str, Enum):
    REQUESTED = "REQUESTED"
    MATCHING = "MATCHING"
    PAYMENT_PENDING = "PAYMENT_PENDING"
    CONFIRMED = "CONFIRMED"
    REJECTED = "REJECTED"
    EXPIRED = "EXPIRED"
    COMPLETED = "COMPLETED"

class RoomStatus(str, Enum):
    ACTIVE = "ACTIVE"
    CLOSED = "CLOSED"

class MessageType(str, Enum):
    TEXT = "TEXT"
    FILE = "FILE"
