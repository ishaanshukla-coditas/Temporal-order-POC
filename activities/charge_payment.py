import asyncio
import os
import random
from temporalio import activity
from activities.validate_order import OrderInput

PAYMENT_FAILURE_RATE: float = float(os.getenv("PAYMENT_FAILURE_RATE", "0.3"))


@activity.defn
async def charge_payment(order: OrderInput) -> str:
    info = activity.info()
    activity.logger.info(
        "charge_payment started | order_id=%s attempt=%d failure_rate=%.0f%%",
        order.order_id,
        info.attempt,
        PAYMENT_FAILURE_RATE * 100,
    )

    await asyncio.sleep(1)

    if random.random() < PAYMENT_FAILURE_RATE:
        reason = (
            f"Payment gateway rejected order {order.order_id} on attempt {info.attempt} "
            "— Temporal will retry automatically"
        )
        activity.logger.warning(
            "charge_payment failed | order_id=%s attempt=%d — triggering retry",
            order.order_id,
            info.attempt,
        )
        raise Exception(reason)

    result = f"Payment of Rs.{order.amount} charged for {order.order_id} on attempt {info.attempt}"
    activity.logger.info(
        "charge_payment completed | order_id=%s attempt=%d",
        order.order_id,
        info.attempt,
    )
    return result
