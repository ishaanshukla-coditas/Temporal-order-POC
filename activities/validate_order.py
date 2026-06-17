import asyncio
from dataclasses import dataclass
from temporalio import activity


@dataclass
class OrderInput:
    order_id: str
    item: str
    address: str
    amount: float


@activity.defn
async def validate_order(order: OrderInput) -> str:
    info = activity.info()
    activity.logger.info(
        "validate_order started | order_id=%s attempt=%d",
        order.order_id,
        info.attempt,
    )

    await asyncio.sleep(0.5)

    if not order.item:
        raise ValueError("Item cannot be empty")
    if not order.address:
        raise ValueError("Address cannot be empty")

    activity.logger.info("validate_order completed | order_id=%s", order.order_id)
    return f"Order {order.order_id} validated"
