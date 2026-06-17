import asyncio
from temporalio import activity
from activities.validate_order import OrderInput


@activity.defn
async def send_confirmation(order: OrderInput) -> str:
    info = activity.info()
    activity.logger.info(
        "send_confirmation started | order_id=%s attempt=%d",
        order.order_id,
        info.attempt,
    )

    await asyncio.sleep(0.5)

    activity.logger.info("send_confirmation completed | order_id=%s", order.order_id)
    return f"Confirmation sent for order {order.order_id}"
