import redis.asyncio as aioredis
from config import settings

# Global reference to redis client connection pool
_redis_client: aioredis.Redis | None = None

async def get_redis() -> aioredis.Redis:
    """Returns the global active Redis client singleton."""
    global _redis_client
    if _redis_client is None:
        _redis_client = await aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return _redis_client

async def close_redis() -> None:
    """Closes the Redis connection pool cleanly during application shutdown."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
