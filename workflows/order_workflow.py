from datetime import timedelta
from temporalio import workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from activities.validate_order import validate_order, OrderInput
    from activities.charge_payment import charge_payment
    from activities.reserve_inventory import reserve_inventory
    from activities.notify_restaurant import notify_restaurant
    from activities.send_confirmation import send_confirmation


@workflow.defn
class OrderWorkflow:

    def __init__(self):
        self._status = "started"
        self._restaurant_confirmed = False

    # ── SIGNAL ──────────────────────────────────────────────────────────
    # External code (the API) sends this message into the running workflow.
    # The workflow is paused at wait_condition until this arrives.
    @workflow.signal
    async def restaurant_ready(self):
        self._restaurant_confirmed = True
        workflow.logger.info("Signal received: restaurant confirmed ready")

    # ── QUERY ───────────────────────────────────────────────────────────
    # Anyone can read the current in-memory status without stopping the workflow.
    @workflow.query
    def get_status(self) -> str:
        return self._status

    # ── MAIN ENTRY POINT ────────────────────────────────────────────────
    @workflow.run
    async def run(self, order: OrderInput) -> str:

        # Shared retry policy applied to every activity.
        # When charge_payment fails on attempt 1, Temporal uses this policy
        # to schedule a retry — only for that one activity.
        retry_policy = RetryPolicy(
            initial_interval=timedelta(seconds=2),
            backoff_coefficient=2.0,
            maximum_attempts=3,
            maximum_interval=timedelta(seconds=10),
        )

        # ── Step 1: Validate ─────────────────────────────────────────────
        # Runs once. Result is recorded in Temporal's event history.
        # If a later activity fails and retries, this step is NOT re-run.
        self._status = "validating_order"
        workflow.logger.info("[WORKFLOW] Starting step 1 — validate_order")
        await workflow.execute_activity(
            validate_order,
            order,
            start_to_close_timeout=timedelta(seconds=10),
            retry_policy=retry_policy,
        )
        workflow.logger.info("[WORKFLOW] Step 1 complete — validate_order result is in history")

        # ── Step 2: Payment ──────────────────────────────────────────────
        # DEMO: random failure (PAYMENT_FAILURE_RATE %, default 30%).
        # When it fails, Temporal retries ONLY this activity — Step 1 stays done.
        self._status = "charging_payment"
        workflow.logger.info("[WORKFLOW] Starting step 2 — charge_payment")
        await workflow.execute_activity(
            charge_payment,
            order,
            start_to_close_timeout=timedelta(seconds=15),
            retry_policy=retry_policy,
        )
        workflow.logger.info("[WORKFLOW] Step 2 complete — charge_payment succeeded")

        # ── Step 3: Inventory ────────────────────────────────────────────
        # Long-running activity with heartbeats to stay alive.
        self._status = "reserving_inventory"
        workflow.logger.info("[WORKFLOW] Starting step 3 — reserve_inventory")
        await workflow.execute_activity(
            reserve_inventory,
            order,
            start_to_close_timeout=timedelta(seconds=20),
            heartbeat_timeout=timedelta(seconds=5),
            retry_policy=retry_policy,
        )
        workflow.logger.info("[WORKFLOW] Step 3 complete — reserve_inventory result is in history")

        # ── Step 4: Wait for signal ──────────────────────────────────────
        # Workflow parks here durably (zero CPU/memory) until the signal
        # or the 10-minute timeout fires.
        self._status = "waiting_for_restaurant"
        workflow.logger.info("[WORKFLOW] Pausing at signal checkpoint — waiting for restaurant_ready")
        await workflow.wait_condition(
            lambda: self._restaurant_confirmed,
            timeout=timedelta(minutes=10),
        )
        workflow.logger.info("[WORKFLOW] Signal received — resuming")

        # ── Step 4b: Notify restaurant ───────────────────────────────────
        self._status = "notifying_restaurant"
        workflow.logger.info("[WORKFLOW] Starting step 4 — notify_restaurant")
        await workflow.execute_activity(
            notify_restaurant,
            order,
            start_to_close_timeout=timedelta(seconds=10),
            retry_policy=retry_policy,
        )

        # ── Step 5: Confirmation ─────────────────────────────────────────
        self._status = "sending_confirmation"
        workflow.logger.info("[WORKFLOW] Starting step 5 — send_confirmation")
        await workflow.execute_activity(
            send_confirmation,
            order,
            start_to_close_timeout=timedelta(seconds=10),
            retry_policy=retry_policy,
        )

        self._status = "completed"
        workflow.logger.info("[WORKFLOW] All 5 activities done — workflow complete")
        return f"Order {order.order_id} fully processed"
