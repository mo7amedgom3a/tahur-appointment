from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # App General Settings
    APP_NAME: str = "Tahur API"
    DEBUG: bool = True

    # Cryptography & Token Signatures
    SECRET_KEY: str = "tahur-super-secret-key-change-in-production-123456"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    # Database Persistence Setup
    DATABASE_URL: str = "sqlite+aiosqlite:///./tahur.db"

    # Memory Store Setup
    REDIS_URL: str = "redis://localhost:6379/0"

    # Static Media Files storage
    UPLOAD_DIR: str = "./uploads"
    MAX_FILE_SIZE_MB: int = 10

    # Real-time Matching Loops settings
    INVITATION_TIMEOUT_SECONDS: int = 20
    PAYMENT_RESERVATION_TTL_SECONDS: int = 300   # 5 minutes
    DOCTOR_PRESENCE_TTL_SECONDS: int = 15         # Heartbeat expiration window

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore"
    }

settings = Settings()
