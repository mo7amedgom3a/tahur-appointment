import os
import asyncio
import pytest
from typing import AsyncGenerator, Generator, Optional
from httpx import AsyncClient, ASGITransport

# Set the test database URL prior to importing database or main models!
from config import settings
settings.DATABASE_URL = "sqlite+aiosqlite:///./test_temp.db"

from database import Base, engine, AsyncSessionLocal
from sqlalchemy.ext.asyncio import AsyncSession
from main import app
from core.dependencies import get_db, get_redis

class MockRedis:
    """Mock Redis client simulating key, set, and hash operations in-memory for testing."""
    def __init__(self) -> None:
        self.store = {}
        self.sets = {}
        self.hashes = {}
        
    async def sadd(self, name: str, *values: str) -> int:
        if name not in self.sets:
            self.sets[name] = set()
        count = 0
        for v in values:
            if v not in self.sets[name]:
                self.sets[name].add(v)
                count += 1
        return count
        
    async def srem(self, name: str, *values: str) -> int:
        if name not in self.sets:
            return 0
        count = 0
        for v in values:
            if v in self.sets[name]:
                self.sets[name].remove(v)
                count += 1
        return count
        
    async def smembers(self, name: str) -> set:
        return self.sets.get(name, set())
        
    async def setex(self, name: str, time: int, value: str) -> None:
        self.store[name] = value
        
    async def get(self, name: str) -> Optional[str]:
        return self.store.get(name)
        
    async def delete(self, *names: str) -> int:
        count = 0
        for name in names:
            if name in self.store:
                self.store.pop(name)
                count += 1
            if name in self.sets:
                self.sets.pop(name)
                count += 1
            if name in self.hashes:
                self.hashes.pop(name)
                count += 1
        return count
        
    async def hset(self, name: str, mapping: dict) -> None:
        if name not in self.hashes:
            self.hashes[name] = {}
        self.hashes[name].update(mapping)
        
    async def hget(self, name: str, key: str) -> Optional[str]:
        return self.hashes.get(name, {}).get(key)
        
    async def exists(self, name: str) -> bool:
        return name in self.store or name in self.sets or name in self.hashes

@pytest.fixture(scope="session")
def event_loop() -> Generator[asyncio.AbstractEventLoop, None, None]:
    """Overrides standard event loop to match session-wide async scopes."""
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()

@pytest.fixture(autouse=True)
async def setup_test_db() -> AsyncGenerator[None, None]:
    """Rebuilds database tables brand-new for every single test to guarantee isolation."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        
    # Clean up test database file if it exists locally
    try:
        if os.path.exists("./test_temp.db"):
            os.remove("./test_temp.db")
    except Exception:
        pass

@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Generates independent database sessions mapping cleanly to rollback parameters."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise

@pytest.fixture
def mock_redis() -> MockRedis:
    """Fixture providing isolated MockRedis mock clients."""
    return MockRedis()

@pytest.fixture
async def client(db_session: AsyncSession, mock_redis: MockRedis) -> AsyncGenerator[AsyncClient, None]:
    """Mocks FastAPI dependency injection, exposing isolated httpx AsyncClients."""
    async def override_get_db():
        yield db_session
        
    async def override_get_redis():
        return mock_redis
        
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = override_get_redis
    
    # Establish dynamic local transport client
    async with AsyncClient(
        transport=ASGITransport(app=app), 
        base_url="http://test"
    ) as ac:
        yield ac
        
    app.dependency_overrides.clear()
