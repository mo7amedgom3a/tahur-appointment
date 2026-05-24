import redis.asyncio as aioredis
from config import settings

async def register_doctor_online(redis: aioredis.Redis, doctor_id: int) -> None:
    """Explicitly adds a doctor to the Redis online pool and sets presence heartbeat TTL."""
    doc_id_str = str(doctor_id)
    await redis.sadd("doctors:online", doc_id_str)
    await redis.setex(
        f"doctor:presence:{doctor_id}", 
        settings.DOCTOR_PRESENCE_TTL_SECONDS, 
        "ONLINE"
    )

async def handle_heartbeat(redis: aioredis.Redis, doctor_id: int) -> None:
    """Updates presence tracking timers every time a doctor WS HEARTBEAT event is received."""
    await register_doctor_online(redis, doctor_id)

async def remove_doctor_from_pool(redis: aioredis.Redis, doctor_id: int) -> None:
    """Cleans up Redis states when a doctor disconnects or goes offline."""
    doc_id_str = str(doctor_id)
    await redis.srem("doctors:online", doc_id_str)
    await redis.delete(f"doctor:presence:{doctor_id}")
