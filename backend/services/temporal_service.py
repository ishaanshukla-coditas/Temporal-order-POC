import logging
from datetime import datetime, timezone
from typing import Optional

from temporalio.client import Client
from temporalio.exceptions import WorkflowAlreadyStartedError
from temporalio.service import RPCError
from temporalio.api.enums.v1 import EventType as TemporalEventType

from backend.config import TEMPORAL_HOST, TEMPORAL_TASK_QUEUE, TEMPORAL_NAMESPACE
from workflows.order_workflow import OrderWorkflow
from activities.validate_order import OrderInput

logger = logging.getLogger(__name__)

_client: Optional[Client] = None


async def get_temporal_client() -> Client:
    """Singleton Temporal client — connects once, reuses the gRPC connection."""
    global _client
    if _client is None:
        _client = await Client.connect(TEMPORAL_HOST, namespace=TEMPORAL_NAMESPACE)
    return _client


async def start_order_workflow(order_id: str, order_input: OrderInput) -> str:
    client = await get_temporal_client()
    workflow_id = f"order-{order_id}"
    try:
        handle = await client.start_workflow(
            OrderWorkflow.run,
            order_input,
            id=workflow_id,
            task_queue=TEMPORAL_TASK_QUEUE,
        )
        return handle.result_run_id or ""
    except WorkflowAlreadyStartedError:
        handle = client.get_workflow_handle(workflow_id)
        return handle.result_run_id or ""


async def get_workflow_status(workflow_id: str) -> Optional[str]:
    try:
        client = await get_temporal_client()
        handle = client.get_workflow_handle(workflow_id)
        return await handle.query(OrderWorkflow.get_status)
    except RPCError as e:
        err = str(e).lower()
        if "not found" in err or "does not exist" in err or "no recent polls" in err:
            return None
        return None
    except Exception:
        return None


async def send_signal(workflow_id: str, signal_name: str) -> bool:
    try:
        client = await get_temporal_client()
        handle = client.get_workflow_handle(workflow_id)
        if signal_name == "restaurant_ready":
            await handle.signal(OrderWorkflow.restaurant_ready)
        return True
    except Exception:
        return False


def _event_type_name(raw) -> str:
    """Convert raw proto int EventType to its string name, stripping EVENT_TYPE_ prefix."""
    try:
        return TemporalEventType.Name(raw).replace("EVENT_TYPE_", "", 1)
    except Exception:
        return str(raw)


def _proto_timestamp_to_iso(ts) -> Optional[str]:
    """Convert a google.protobuf.Timestamp to an ISO-8601 string."""
    if ts is None:
        return None
    try:
        # proto Timestamp has ToDatetime()
        if hasattr(ts, "ToDatetime"):
            dt = ts.ToDatetime(tzinfo=timezone.utc)
            return dt.isoformat()
        # already a Python datetime
        if hasattr(ts, "isoformat"):
            return ts.isoformat()
        # fallback: seconds epoch
        if hasattr(ts, "seconds"):
            dt = datetime.fromtimestamp(ts.seconds, tz=timezone.utc)
            return dt.isoformat()
    except Exception:
        pass
    return None


async def get_workflow_history(workflow_id: str) -> list:
    """
    Stream the full Temporal event history for a workflow and return a list
    of plain dicts safe for JSON serialisation.
    """
    try:
        client = await get_temporal_client()
        handle = client.get_workflow_handle(workflow_id)

        events = []
        # event_id → (activity_name, attempt) for SCHEDULED events
        scheduled_attempts: dict[int, tuple[str, int]] = {}
        # per-activity-name schedule counter to derive attempt numbers
        activity_schedule_count: dict[str, int] = {}

        async for event in handle.fetch_history_events():
            event_type = _event_type_name(event.event_type)
            timestamp = _proto_timestamp_to_iso(event.event_time)

            event_dict: dict = {
                "event_id": event.event_id,
                "event_type": event_type,
                "timestamp": timestamp,
            }

            try:
                if event_type == "ACTIVITY_TASK_SCHEDULED":
                    attr = event.activity_task_scheduled_event_attributes
                    name = str(attr.activity_type.name) if attr.activity_type else ""
                    # Attempt = how many times this activity has been scheduled so far
                    activity_schedule_count[name] = activity_schedule_count.get(name, 0) + 1
                    attempt = activity_schedule_count[name]
                    event_dict["activity_name"] = name
                    event_dict["attempt"] = attempt
                    scheduled_attempts[event.event_id] = (name, attempt)

                elif event_type == "ACTIVITY_TASK_COMPLETED":
                    attr = event.activity_task_completed_event_attributes
                    sched_id = int(attr.scheduled_event_id)
                    event_dict["result"] = "completed"
                    event_dict["scheduled_event_id"] = sched_id
                    if sched_id in scheduled_attempts:
                        event_dict["activity_name"] = scheduled_attempts[sched_id][0]
                        event_dict["attempt"] = scheduled_attempts[sched_id][1]

                elif event_type == "ACTIVITY_TASK_FAILED":
                    attr = event.activity_task_failed_event_attributes
                    sched_id = int(attr.scheduled_event_id)
                    event_dict["failure_message"] = attr.failure.message if attr.failure else ""
                    if sched_id in scheduled_attempts:
                        event_dict["activity_name"] = scheduled_attempts[sched_id][0]
                        event_dict["attempt"] = scheduled_attempts[sched_id][1]

                elif event_type == "WORKFLOW_EXECUTION_SIGNALED":
                    attr = event.workflow_execution_signaled_event_attributes
                    event_dict["signal_name"] = attr.signal_name

                elif event_type == "TIMER_STARTED":
                    attr = event.timer_started_event_attributes
                    event_dict["timer_id"] = str(attr.timer_id)

                elif event_type == "TIMER_FIRED":
                    attr = event.timer_fired_event_attributes
                    event_dict["timer_id"] = str(attr.timer_id)

            except Exception:
                pass  # always append the event even if attr extraction fails

            events.append(event_dict)

        return events

    except Exception as exc:
        logger.error("get_workflow_history error for %s: %s: %s", workflow_id, type(exc).__name__, exc)
        return []
