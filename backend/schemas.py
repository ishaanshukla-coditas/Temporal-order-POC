from datetime import datetime
from typing import Optional, List, Any, Dict
from pydantic import BaseModel


class CreateOrderRequest(BaseModel):
    item: str
    address: str
    amount: float


class OrderEventResponse(BaseModel):
    id: int
    order_id: str
    event_type: str
    event_data: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class OrderResponse(BaseModel):
    id: int
    order_id: str
    item: str
    address: str
    amount: float
    status: str
    temporal_workflow_id: Optional[str] = None
    temporal_run_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class OrderDetailResponse(OrderResponse):
    events: List[Dict[str, Any]] = []


class SignalRequest(BaseModel):
    signal_name: str


class StatusResponse(BaseModel):
    order_id: str
    status: str
    temporal_status: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    temporal: str


class ErrorResponse(BaseModel):
    error: str
    detail: str
