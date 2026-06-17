import json
import random
from datetime import datetime
from sqlalchemy.orm import Session

from backend.models import Order, OrderEvent
from backend.schemas import CreateOrderRequest
from backend.services.temporal_service import (
    start_order_workflow,
    get_workflow_status,
    send_signal,
    get_workflow_history,
)
from activities.validate_order import OrderInput


def generate_order_id() -> str:
    date_str = datetime.utcnow().strftime("%Y%m%d")
    suffix = random.randint(1000, 9999)
    return f"ORD-{date_str}-{suffix}"


def save_event(db: Session, order_id: str, event_type: str, data: dict = None):
    event = OrderEvent(
        order_id=order_id,
        event_type=event_type,
        event_data=json.dumps(data) if data else None,
    )
    db.add(event)
    db.commit()


async def create_order(db: Session, req: CreateOrderRequest) -> Order:
    order_id = generate_order_id()

    order = Order(
        order_id=order_id,
        item=req.item,
        address=req.address,
        amount=req.amount,
        status="started",
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    order_input = OrderInput(
        order_id=order_id,
        item=req.item,
        address=req.address,
        amount=req.amount,
    )

    try:
        run_id = await start_order_workflow(order_id, order_input)
        workflow_id = f"order-{order_id}"
        order.temporal_workflow_id = workflow_id
        order.temporal_run_id = run_id
        db.commit()
        db.refresh(order)
        save_event(db, order_id, "workflow_started", {"workflow_id": workflow_id, "run_id": run_id})
    except Exception as e:
        order.status = "failed"
        db.commit()
        raise RuntimeError(f"Failed to start Temporal workflow: {e}") from e

    return order


async def list_orders(db: Session) -> list[Order]:
    orders = db.query(Order).order_by(Order.created_at.desc()).all()
    for order in orders:
        if order.temporal_workflow_id and order.status not in ("completed", "failed"):
            live_status = await get_workflow_status(order.temporal_workflow_id)
            if live_status and live_status != order.status:
                order.status = live_status
                order.updated_at = datetime.utcnow()
                db.commit()
    return orders


async def get_order(db: Session, order_id: str) -> tuple[Order, list]:
    order = db.query(Order).filter(Order.order_id == order_id).first()
    if not order:
        return None, []

    if order.temporal_workflow_id:
        live_status = await get_workflow_status(order.temporal_workflow_id)
        if live_status and live_status != order.status:
            order.status = live_status
            order.updated_at = datetime.utcnow()
            db.commit()

        history = await get_workflow_history(order.temporal_workflow_id)
    else:
        history = []

    return order, history


async def signal_order(db: Session, order_id: str, signal_name: str) -> bool:
    order = db.query(Order).filter(Order.order_id == order_id).first()
    if not order or not order.temporal_workflow_id:
        return False

    success = await send_signal(order.temporal_workflow_id, signal_name)
    if success:
        save_event(db, order_id, "signal_sent", {"signal": signal_name})
    return success


async def get_order_status(db: Session, order_id: str) -> dict:
    order = db.query(Order).filter(Order.order_id == order_id).first()
    if not order:
        return None

    temporal_status = None
    if order.temporal_workflow_id:
        temporal_status = await get_workflow_status(order.temporal_workflow_id)

    return {
        "order_id": order_id,
        "status": order.status,
        "temporal_status": temporal_status,
    }
