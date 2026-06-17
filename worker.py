import asyncio
import logging
import signal
from dotenv import load_dotenv

load_dotenv()

from temporalio.client import Client
from temporalio.worker import Worker

from backend.config import TEMPORAL_HOST, TEMPORAL_TASK_QUEUE, TEMPORAL_NAMESPACE
from workflows.order_workflow import OrderWorkflow
from activities.validate_order import validate_order
from activities.charge_payment import charge_payment
from activities.reserve_inventory import reserve_inventory
from activities.notify_restaurant import notify_restaurant
from activities.send_confirmation import send_confirmation

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger(__name__)


async def main():
    logger.info("Connecting to Temporal at %s (namespace: %s)", TEMPORAL_HOST, TEMPORAL_NAMESPACE)
    client = await Client.connect(TEMPORAL_HOST, namespace=TEMPORAL_NAMESPACE)

    worker = Worker(
        client,
        task_queue=TEMPORAL_TASK_QUEUE,
        workflows=[OrderWorkflow],
        activities=[
            validate_order,
            charge_payment,
            reserve_inventory,
            notify_restaurant,
            send_confirmation,
        ],
    )

    shutdown_event = asyncio.Event()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, shutdown_event.set)
        except (NotImplementedError, AttributeError):
            signal.signal(sig, lambda s, f: shutdown_event.set())

    logger.info("Worker started | queue=%s | host=%s", TEMPORAL_TASK_QUEUE, TEMPORAL_HOST)
    logger.info("Temporal Web UI: http://localhost:8233")
    logger.info("Press Ctrl+C to stop")

    async with worker:
        await shutdown_event.wait()

    logger.info("Worker stopped cleanly")


asyncio.run(main())
