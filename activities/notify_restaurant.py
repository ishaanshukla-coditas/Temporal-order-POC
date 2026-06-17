import asyncio
from temporalio import activity
from activities.validate_order import OrderInput


@activity.defn
async def notify_restaurant(order: OrderInput) -> str:
    info = activity.info()
    activity.logger.info(
        "notify_restaurant started | order_id=%s attempt=%d",
        order.order_id,
        info.attempt,
    )

    await asyncio.sleep(0.5)

    activity.logger.info("notify_restaurant completed | order_id=%s", order.order_id)
    return f"Restaurant notified for order {order.order_id}"
