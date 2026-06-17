from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.schemas import (
    CreateOrderRequest,
    OrderResponse,
    OrderDetailResponse,
    SignalRequest,
    StatusResponse,
)
from backend.services import order_service

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.post("", response_model=OrderResponse, status_code=201)
async def create_order(req: CreateOrderRequest, db: Session = Depends(get_db)):
    try:
        order = await order_service.create_order(db, req)
        return order
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get("", response_model=list[OrderResponse])
async def list_orders(db: Session = Depends(get_db)):
    return await order_service.list_orders(db)


@router.get("/{order_id}", response_model=OrderDetailResponse)
async def get_order(order_id: str, db: Session = Depends(get_db)):
    order, history = await order_service.get_order(db, order_id)
    if not order:
        raise HTTPException(status_code=404, detail=f"Order {order_id} not found")

    base = OrderResponse.model_validate(order)
    result = OrderDetailResponse(**base.model_dump(), events=history)
    return result


@router.post("/{order_id}/signal")
async def signal_order(order_id: str, req: SignalRequest, db: Session = Depends(get_db)):
    order, _ = await order_service.get_order(db, order_id)
    if not order:
        raise HTTPException(status_code=404, detail=f"Order {order_id} not found")

    success = await order_service.signal_order(db, order_id, req.signal_name)
    if not success:
        raise HTTPException(status_code=400, detail="Failed to send signal to workflow")
    return {"success": True, "message": f"Signal '{req.signal_name}' sent"}


@router.get("/{order_id}/status", response_model=StatusResponse)
async def get_order_status(order_id: str, db: Session = Depends(get_db)):
    result = await order_service.get_order_status(db, order_id)
    if not result:
        raise HTTPException(status_code=404, detail=f"Order {order_id} not found")
    return result
