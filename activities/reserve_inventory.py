import asyncio
from temporalio import activity
from activities.validate_order import OrderInput


@activity.defn
async def reserve_inventory(order: OrderInput) -> str:
    info = activity.info()
    activity.logger.info(
        "reserve_inventory started | order_id=%s attempt=%d",
        order.order_id,
        info.attempt,
    )

    for i in range(3):
        await asyncio.sleep(0.5)
        activity.heartbeat(f"step {i + 1} of 3")
        activity.logger.info(
            "reserve_inventory heartbeat | order_id=%s step=%d/3",
            order.order_id,
            i + 1,
        )

    activity.logger.info("reserve_inventory completed | order_id=%s", order.order_id)
    return f"Inventory reserved for {order.item}"
