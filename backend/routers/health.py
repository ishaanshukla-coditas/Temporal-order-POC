from fastapi import APIRouter
from backend.services.temporal_service import get_temporal_client

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
async def health_check():
    try:
        await get_temporal_client()
        temporal_status = "connected"
    except Exception:
        temporal_status = "disconnected"
    return {"status": "ok", "temporal": temporal_status}
