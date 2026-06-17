# Temporal Order POC — Complete Backend & Temporal Documentation

> Written for a developer who wants to understand not just *what* each file does,
> but *why* it exists and exactly *where* Temporal enters, does its work, and exits
> for every request the frontend makes.

---

## Table of Contents

1. [System Architecture](#1-system-architecture)
2. [How the Four Processes Talk to Each Other](#2-how-the-four-processes-talk-to-each-other)
3. [Backend File Reference](#3-backend-file-reference)
4. [Temporal Concepts Implemented](#4-temporal-concepts-implemented)
5. [Complete Request → Response Flows](#5-complete-request--response-flows)
   - [POST /api/orders — Place an order](#51-post-apiorders--place-an-order)
   - [GET /api/orders — Dashboard refresh](#52-get-apiorders--dashboard-refresh)
   - [GET /api/orders/{id} — Order detail + timeline](#53-get-apiordersid--order-detail--timeline)
   - [POST /api/orders/{id}/signal — Notify restaurant](#54-post-apiordersidsignal--notify-restaurant)
   - [GET /api/orders/{id}/status — Live status poll](#55-get-apiordersidstatus--live-status-poll)
6. [The Workflow Step-by-Step](#6-the-workflow-step-by-step)
7. [Database Design Decisions](#7-database-design-decisions)
8. [Error Handling Map](#8-error-handling-map)
9. [Key Temporal SDK Calls Explained](#9-key-temporal-sdk-calls-explained)

---

## 1. System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        BROWSER  :5173                               │
│                         React + Vite                                │
│  Dashboard.jsx       → polls GET /api/orders every 3 seconds        │
│  OrderDetail.jsx     → polls GET /api/orders/{id} every 2 seconds   │
│  OrderForm.jsx       → fires POST /api/orders on submit             │
│  OrderCard.jsx       → fires POST /api/orders/{id}/signal on button │
└───────────────────────────┬─────────────────────────────────────────┘
                            │  HTTP via Vite proxy (/api → :8000)
                            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    FASTAPI BACKEND  :8000                           │
│                                                                     │
│  Routers ──► Services ──► temporal_service.py ──► Temporal Client  │
│                     │                                               │
│                     └──► order_service.py ──► SQLite (orders.db)   │
└───────────────────────────┬─────────────────────────────────────────┘
                            │  gRPC on :7233
                            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   TEMPORAL SERVER  :7233                            │
│                                                                     │
│  Stores workflow history, manages task queues, handles retry logic, │
│  durable timers, signal routing, and workflow state machine.        │
│                         │                                           │
│  Web UI at :8233        │  Internal task queue                      │
└─────────────────────────┼───────────────────────────────────────────┘
                          │  gRPC on :7233  (Worker polls the queue)
                          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      WORKER  (worker.py)                            │
│                                                                     │
│  Registers: OrderWorkflow + 5 Activities                            │
│  Long-polls task queue "order-processing-queue"                     │
│  Executes activities in the same Python process                     │
└─────────────────────────────────────────────────────────────────────┘
```

**Critical distinction:**
- The **FastAPI backend** is a Temporal *client* — it starts workflows and queries them.
- The **Worker** is the Temporal *executor* — it runs the actual workflow and activity code.
- These are separate OS processes. FastAPI does NOT manage the worker.

---

## 2. How the Four Processes Talk to Each Other

| From | To | Protocol | What is transferred |
|------|----|----------|---------------------|
| React | FastAPI | HTTP/JSON via Vite proxy | REST requests/responses |
| FastAPI | Temporal Server | gRPC (`localhost:7233`) | Start workflow, send signal, query status, fetch history |
| Temporal Server | Worker | gRPC (long-poll) | Workflow tasks, activity tasks |
| Worker | Temporal Server | gRPC | Activity results, heartbeats, workflow decisions |
| FastAPI | SQLite | SQLAlchemy ORM | Read/write order rows and event rows |

The React app never talks to Temporal directly.
The FastAPI backend never executes a single line of workflow or activity code.
The Worker never touches the HTTP layer or SQLite.

---

## 3. Backend File Reference

### `backend/main.py` — Application Entry Point

```
FastAPI app
├── lifespan context manager  (runs on startup and shutdown)
│   ├── Base.metadata.create_all()   → creates SQLite tables if missing
│   └── get_temporal_client()        → tests Temporal connection at boot
├── CORSMiddleware                   → allows requests from localhost:5173
├── include_router(health.router)    → mounts GET /api/health
├── include_router(orders.router)    → mounts all /api/orders/* routes
└── global exception_handler         → catches unhandled exceptions → JSON
```

**Why a lifespan?**
FastAPI's `lifespan` is the correct place for startup/shutdown code in modern async
FastAPI (replaces the old `@app.on_event("startup")`). It uses a context manager:
everything before `yield` runs at startup; everything after runs at shutdown.

---

### `backend/database.py` — Database Layer

```python
engine = create_engine("sqlite:///./orders.db", connect_args={"check_same_thread": False})
```

- `orders.db` is created in the working directory (project root).
- `check_same_thread=False` is required for SQLite because FastAPI's async request
  handlers may use the same SQLite connection from different threads in the threadpool.
- `SessionLocal` is a factory. Every HTTP request gets its own session via `get_db()`.
- `Base(DeclarativeBase)` is the SQLAlchemy 2.0 base class. All models inherit from it.

**Why SQLAlchemy 2.0 style?**
The old `declarative_base()` from `sqlalchemy.ext.declarative` is deprecated in
SQLAlchemy 2.0. The new `DeclarativeBase` class avoids deprecation warnings and
is compatible with type checkers.

---

### `backend/models.py` — Database Models

**Table: `orders`**

| Column | Type | Purpose |
|--------|------|---------|
| `order_id` | TEXT UNIQUE | Business key (e.g., `ORD-20240616-4821`). Also used as part of Temporal's workflow ID. |
| `status` | TEXT | Last known status, synced from Temporal on each read. |
| `temporal_workflow_id` | TEXT | The exact Temporal workflow ID (`order-{order_id}`). Used to get a handle for queries/signals. |
| `temporal_run_id` | TEXT | The specific execution run. A workflow can have multiple runs (e.g., if it timed out and was re-run). The run_id pinpoints the exact one. |

**Table: `order_events`**

Append-only audit log. Stores application-level events (workflow started, signal sent).
Note: this is *not* the same as Temporal's own event history — those are fetched live
from Temporal for the timeline. This table only stores events that our backend itself emits.

---

### `backend/schemas.py` — Pydantic Schemas

Pydantic models serve two roles:
1. **Request validation** — FastAPI validates the incoming JSON body against these before
   calling the route handler. Invalid payloads return HTTP 422 automatically.
2. **Response serialisation** — FastAPI uses the `response_model` to filter and serialise
   the returned data, preventing accidental leakage of internal fields.

`OrderDetailResponse` extends `OrderResponse` with an `events: List[Dict]` field.
The events list is populated from Temporal's workflow history, not from the DB.

---

### `backend/routers/orders.py` — HTTP Route Handlers

Each route handler does the minimum:
1. Validate inputs (done by Pydantic automatically)
2. Call the service layer
3. Convert service errors to appropriate HTTP status codes
4. Return the response model

Route handlers do **not** contain business logic or Temporal calls directly.
That separation makes the service layer independently testable.

---

### `backend/services/order_service.py` — Business Logic

This is the orchestration layer. It knows about:
- **SQLite** — read and write orders/events
- **Temporal** — via `temporal_service.py` calls

It does not know about HTTP. Functions are `async` because Temporal SDK calls are async.

Key functions:

| Function | SQLite ops | Temporal ops |
|----------|-----------|--------------|
| `create_order` | INSERT order, UPDATE run_id, INSERT event | `start_order_workflow` |
| `list_orders` | SELECT all orders, UPDATE status | `get_workflow_status` for each running order |
| `get_order` | SELECT one order, UPDATE status | `get_workflow_status` + `get_workflow_history` |
| `signal_order` | SELECT order, INSERT event | `send_signal` |
| `get_order_status` | SELECT order | `get_workflow_status` |

---

### `backend/services/temporal_service.py` — Temporal SDK Calls

This is the **only file** that imports from `temporalio`. It acts as an anti-corruption
layer: the rest of the backend never touches the Temporal SDK directly.

```python
_client: Optional[Client] = None

async def get_temporal_client() -> Client:
    global _client
    if _client is None:
        _client = await Client.connect("localhost:7233")
    return _client
```

**Why a singleton?**
Creating a `Client` opens a gRPC connection to `localhost:7233`. gRPC connections are
expensive to create and designed to be long-lived. A new connection per request would
be wasteful and slow. The singleton is created once at first use and reused for the
lifetime of the process.

---

## 4. Temporal Concepts Implemented

### 4.1 Workflow

```python
# workflows/order_workflow.py
@workflow.defn
class OrderWorkflow:
    async def run(self, order: OrderInput) -> str: ...
```

A **Workflow** is a durable function. "Durable" means: if the process crashes mid-way,
Temporal can replay the entire workflow from its event history to reconstruct the exact
in-memory state, then continue from where it left off. No data is lost.

Workflows must be **deterministic** — no random numbers, no `datetime.now()`, no I/O.
All non-deterministic work is delegated to Activities.

### 4.2 Activity

```python
# activities/charge_payment.py
@activity.defn
async def charge_payment(order: OrderInput) -> str:
    if random.random() < 0.3:          # ← allowed here, not in workflow
        raise Exception("Payment gateway timeout")
    ...
```

An **Activity** is the unit of fallible, non-deterministic work. Activities:
- Can call external APIs, read files, query databases
- Can fail and be retried automatically
- Are scheduled by the workflow and executed by the worker

### 4.3 Retry Policy

```python
# workflows/order_workflow.py
retry_policy = RetryPolicy(
    initial_interval=timedelta(seconds=1),
    backoff_coefficient=2.0,       # 1s → 2s → 4s → 8s
    maximum_attempts=3,
    maximum_interval=timedelta(seconds=10),
)
```

When `charge_payment` throws an exception, Temporal does **not** re-run the whole
workflow. It:
1. Records `ActivityTaskFailed` in the event history
2. Waits `initial_interval * backoff_coefficient^(attempt-1)` seconds
3. Schedules the activity again (new `ActivityTaskScheduled` event)
4. After `maximum_attempts`, the workflow itself fails with `ActivityError`

This is visible in the timeline as red `ACTIVITY_TASK_FAILED` events followed by
new `ACTIVITY_TASK_SCHEDULED` events.

### 4.4 Signal

```python
# workflows/order_workflow.py
@workflow.signal
async def restaurant_ready(self):
    self._restaurant_confirmed = True

# Then in the run() method:
self._status = "waiting_for_restaurant"
await workflow.wait_condition(lambda: self._restaurant_confirmed, timeout=timedelta(minutes=10))
```

A **Signal** is an asynchronous message sent *into* a running workflow from outside.
The workflow parks at `wait_condition` — it is suspended in Temporal's database, using
zero CPU or memory — until either the signal arrives or the 10-minute timer fires.

From the backend:
```python
# temporal_service.py
await handle.signal(OrderWorkflow.restaurant_ready)
```

When the user clicks "Notify Restaurant Ready", FastAPI sends this gRPC call to
Temporal, which routes it to the workflow's in-memory state via the worker. The
`_restaurant_confirmed` flag flips to `True`, `wait_condition` unblocks, and
execution resumes.

### 4.5 Query

```python
# workflows/order_workflow.py
@workflow.query
def get_status(self) -> str:
    return self._status
```

A **Query** is a synchronous read of a workflow's current in-memory state.
It does not advance the workflow — it only reads. Queries are answered by the worker
that is currently hosting the workflow execution.

From the backend:
```python
# temporal_service.py
result = await handle.query(OrderWorkflow.get_status)
```

This is called on **every** GET /api/orders request for all running orders, and on
every GET /api/orders/{id} request. It gives the true live status, not a stale DB value.

### 4.6 Heartbeat

```python
# activities/reserve_inventory.py
for i in range(3):
    await asyncio.sleep(0.5)
    activity.heartbeat(f"Reserving inventory step {i + 1} of 3")
```

A **Heartbeat** is a signal from an activity to Temporal saying "I am still alive".
The workflow was configured with `heartbeat_timeout=timedelta(seconds=5)`. If Temporal
doesn't receive a heartbeat within 5 seconds, it considers the activity dead, cancels
it, and schedules a retry on a healthy worker.

Heartbeats are critical for long-running activities (file downloads, database migrations,
external polling loops) where the default `start_to_close_timeout` alone isn't enough
to detect a dead worker.

### 4.7 Durable Timer

```python
await workflow.wait_condition(
    lambda: self._restaurant_confirmed,
    timeout=timedelta(minutes=10),
)
```

The `timeout` parameter creates a **Durable Timer** inside Temporal. Unlike
`asyncio.sleep`, this timer:
- Survives worker restarts
- Survives machine reboots
- Is stored in Temporal's event log as `TimerStarted`
- Fires as `TimerFired` after exactly 10 minutes regardless of process state

If the timer fires before the signal arrives, Temporal raises `asyncio.TimeoutError`
inside the workflow, which can be caught to handle the timeout gracefully.

---

## 5. Complete Request → Response Flows

### 5.1 `POST /api/orders` — Place an order

**Trigger:** User fills the form and clicks "Place Order".

```
Browser
  │
  │  POST /api/orders
  │  Body: { "item": "Paneer Butter Masala", "address": "...", "amount": 250 }
  │
  ▼
Vite Dev Server (proxy)
  │  Forwards to http://localhost:8000/api/orders
  ▼
FastAPI  →  backend/routers/orders.py  →  create_order()
  │
  │  Pydantic validates body → CreateOrderRequest
  │
  ▼
backend/services/order_service.py  →  create_order()
  │
  ├─[1] Generate order_id = "ORD-20240616-4821"
  │
  ├─[2] INSERT into orders (order_id, item, address, amount, status="started")
  │      SQLite commit
  │
  ├─[3] Build OrderInput dataclass:
  │       OrderInput(order_id, item, address, amount)
  │
  ├─[4] Call temporal_service.start_order_workflow(order_id, order_input)
  │        │
  │        ▼
  │     temporal_service.py
  │        │
  │        ├─ get_temporal_client()  → reuses singleton gRPC connection to :7233
  │        │
  │        └─ client.start_workflow(
  │               OrderWorkflow.run,           ← which workflow class to run
  │               order_input,                 ← argument passed to run()
  │               id="order-ORD-20240616-4821",← unique workflow ID
  │               task_queue="order-processing-queue"
  │           )
  │           │
  │           │  gRPC: StartWorkflowExecution RPC → Temporal Server :7233
  │           │
  │           │  Temporal Server:
  │           │  1. Creates a new workflow execution in its database
  │           │  2. Appends WorkflowExecutionStarted to the event history
  │           │  3. Schedules a WorkflowTask on "order-processing-queue"
  │           │  4. Returns run_id = "abc123..."
  │           │
  │           ▼
  │        handle.result_run_id  →  "abc123..."   returned to order_service
  │
  ├─[5] UPDATE orders SET temporal_workflow_id="order-ORD-...", temporal_run_id="abc123"
  │      SQLite commit
  │
  ├─[6] INSERT into order_events (order_id, event_type="workflow_started", event_data=...)
  │      SQLite commit
  │
  └─[7] Return Order ORM object
           │
           ▼
        FastAPI serialises via OrderResponse Pydantic schema
           │
           ▼
        HTTP 201 JSON response to browser

Meanwhile, in a completely separate OS process:
  Worker (worker.py) is long-polling "order-processing-queue"
  ← Receives WorkflowTask from Temporal Server
  ← Begins executing OrderWorkflow.run(order_input)
  ← Sets self._status = "validating_order"
  ← Schedules validate_order activity...
  (continues independently of the HTTP request)
```

**Key insight:** The HTTP response returns as soon as the workflow is *started*,
not when it *finishes*. The workflow runs completely asynchronously.

---

### 5.2 `GET /api/orders` — Dashboard refresh

**Trigger:** Dashboard auto-polls every 3 seconds.

```
Browser
  │
  │  GET /api/orders
  ▼
FastAPI  →  backend/routers/orders.py  →  list_orders()
  │
  ▼
backend/services/order_service.py  →  list_orders()
  │
  ├─[1] SELECT * FROM orders ORDER BY created_at DESC
  │      → returns all Order ORM objects
  │
  └─[2] For each order where status NOT IN ('completed', 'failed'):
  │
  │        temporal_service.get_workflow_status("order-ORD-...")
  │           │
  │           ▼
  │        handle.query(OrderWorkflow.get_status)
  │           │
  │           │  gRPC: QueryWorkflow RPC → Temporal Server :7233
  │           │
  │           │  Temporal Server routes query to the Worker that holds
  │           │  the workflow in memory. Worker calls get_status() on
  │           │  the live workflow object and returns self._status.
  │           │
  │           ▼
  │        Returns: "charging_payment"  (or whatever the current step is)
  │
  │        If status changed → UPDATE orders SET status="charging_payment"
  │        SQLite commit
  │
  └─[3] Return updated list of all Order objects
           │
           ▼
        FastAPI serialises via list[OrderResponse]
           │
           ▼
        HTTP 200 JSON array to browser
        React updates all OrderCards and StatusBadges
```

**Key insight:** SQLite is the cache. Temporal is the source of truth.
Every poll syncs the DB to the live workflow state.

---

### 5.3 `GET /api/orders/{id}` — Order detail + timeline

**Trigger:** User clicks an OrderCard, or OrderDetail auto-polls every 2 seconds.

```
Browser
  │
  │  GET /api/orders/ORD-20240616-4821
  ▼
FastAPI  →  backend/routers/orders.py  →  get_order()
  │
  ▼
backend/services/order_service.py  →  get_order()
  │
  ├─[1] SELECT * FROM orders WHERE order_id = "ORD-20240616-4821"
  │
  ├─[2] temporal_service.get_workflow_status("order-ORD-...")
  │      → same query RPC as above
  │      → update DB if status changed
  │
  └─[3] temporal_service.get_workflow_history("order-ORD-...")
           │
           ▼
        handle.fetch_history_events()
           │
           │  gRPC: GetWorkflowExecutionHistory RPC → Temporal Server :7233
           │
           │  Temporal Server streams back the complete event log.
           │  Events are the ground truth of everything that happened.
           │
           │  Example stream:
           │   1. WorkflowExecutionStarted
           │   2. WorkflowTaskScheduled
           │   3. WorkflowTaskStarted
           │   4. WorkflowTaskCompleted
           │   5. ActivityTaskScheduled  (validate_order)
           │   6. ActivityTaskStarted
           │   7. ActivityTaskCompleted
           │   8. ActivityTaskScheduled  (charge_payment)
           │   9. ActivityTaskStarted
           │  10. ActivityTaskFailed     ← payment gateway failed
           │  11. TimerStarted           ← retry backoff timer
           │  12. TimerFired
           │  13. ActivityTaskScheduled  ← retry attempt 2
           │  14. ActivityTaskStarted
           │  15. ActivityTaskCompleted  ← succeeded on retry
           │  16. ActivityTaskScheduled  (reserve_inventory)
           │  ...
           │
           ▼
        temporal_service maps each event to a plain dict:
        {
          "event_id": 10,
          "event_type": "ACTIVITY_TASK_FAILED",
          "timestamp": "2024-06-16T10:23:45Z",
          "failure_message": "Payment gateway timeout...",
          "attempt": 1
        }
           │
           ▼
        Returns list of event dicts
           │
           ▼
        order_service returns (Order ORM, [event dicts])
           │
           ▼
        router builds OrderDetailResponse:
          result = OrderDetailResponse.model_validate(order)
          result.events = history
           │
           ▼
        HTTP 200 JSON with full order + events array
        React renders OrderTimeline with color-coded dots and ConceptLabels
```

---

### 5.4 `POST /api/orders/{id}/signal` — Notify restaurant

**Trigger:** User clicks "Notify Restaurant Ready" on an order card or detail page.

```
Browser
  │
  │  POST /api/orders/ORD-20240616-4821/signal
  │  Body: { "signal_name": "restaurant_ready" }
  ▼
FastAPI  →  backend/routers/orders.py  →  signal_order()
  │
  ├─ get_order() to confirm order exists (returns 404 if not)
  │
  ▼
backend/services/order_service.py  →  signal_order()
  │
  ├─[1] SELECT order by order_id → get temporal_workflow_id
  │
  ├─[2] temporal_service.send_signal("order-ORD-...", "restaurant_ready")
  │         │
  │         ▼
  │      handle.signal(OrderWorkflow.restaurant_ready)
  │         │
  │         │  gRPC: SignalWorkflowExecution RPC → Temporal Server :7233
  │         │
  │         │  Temporal Server:
  │         │  1. Appends WorkflowExecutionSignaled to event history
  │         │  2. Schedules a WorkflowTask for the worker
  │         │
  │         │  Worker receives the WorkflowTask:
  │         │  1. Replays event history to reconstruct workflow state
  │         │  2. Calls OrderWorkflow.restaurant_ready() signal handler
  │         │     → self._restaurant_confirmed = True
  │         │  3. wait_condition(lambda: self._restaurant_confirmed) → True
  │         │  4. Workflow unblocks and continues to "notifying_restaurant"
  │         │
  │         ▼
  │      Returns True
  │
  └─[3] INSERT into order_events (event_type="signal_sent", event_data={"signal":"restaurant_ready"})
         SQLite commit
           │
           ▼
        HTTP 200 { "success": true, "message": "Signal 'restaurant_ready' sent" }
        Browser: next poll (2s) will show status has advanced
```

**Key insight:** The signal call returns almost instantly (sub-100ms). The actual
workflow continuation happens asynchronously in the worker. The frontend will see
the status change on the next 2-second poll.

---

### 5.5 `GET /api/orders/{id}/status` — Live status poll

**Trigger:** Called when you only need the current status without the full history.

```
Browser / API consumer
  │
  │  GET /api/orders/ORD-20240616-4821/status
  ▼
FastAPI  →  backend/routers/orders.py  →  get_order_status()
  │
  ▼
backend/services/order_service.py  →  get_order_status()
  │
  ├─[1] SELECT order by order_id → get temporal_workflow_id
  │
  ├─[2] temporal_service.get_workflow_status("order-ORD-...")
  │      → handle.query(OrderWorkflow.get_status)  [gRPC Query RPC]
  │      → returns "reserving_inventory"
  │
  └─[3] Return:
        {
          "order_id": "ORD-20240616-4821",
          "status": "reserving_inventory",       ← from SQLite (last known)
          "temporal_status": "reserving_inventory"  ← live from Temporal query
        }
           │
           ▼
        HTTP 200 JSON
```

Both fields are included so the caller can see if SQLite is lagging behind Temporal.

---

## 6. The Workflow Step-by-Step

This is what happens inside the Worker after `start_order_workflow` is called.
FastAPI has already responded to the browser by this point.

```
Worker executes OrderWorkflow.run(order_input)
│
├─ STEP 1: Validate Order
│   self._status = "validating_order"
│   └─ execute_activity(validate_order, order, timeout=10s)
│       Worker: runs validate_order() in the same process
│       Activity: validates item/address fields, sleeps 0.5s
│       Temporal records: ActivityTaskScheduled → ActivityTaskStarted → ActivityTaskCompleted
│
├─ STEP 2: Charge Payment  ← this step may fail and retry
│   self._status = "charging_payment"
│   └─ execute_activity(charge_payment, order, timeout=15s, retry_policy=...)
│       Activity: 30% chance of raising Exception
│
│       IF FAILURE (30% chance):
│         Temporal records: ActivityTaskFailed
│         Waits 1 second (initial_interval)
│         Records: TimerStarted, TimerFired
│         Retries: ActivityTaskScheduled (attempt 2)
│         IF FAILURE AGAIN:
│           Waits 2 seconds (1s * backoff_coefficient 2.0)
│           Retries: ActivityTaskScheduled (attempt 3)
│           IF FAILURE AGAIN:
│             Workflow FAILS with ActivityError (max 3 attempts reached)
│         IF SUCCESS on attempt 2 or 3:
│           Records: ActivityTaskCompleted → continues to Step 3
│
│       IF SUCCESS (70% chance):
│         Records: ActivityTaskCompleted → continues to Step 3
│
├─ STEP 3: Reserve Inventory  ← sends heartbeats
│   self._status = "reserving_inventory"
│   └─ execute_activity(reserve_inventory, order, timeout=20s, heartbeat_timeout=5s)
│       Activity loops 3 times, each iteration:
│         sleep 0.5s
│         activity.heartbeat("step N of 3")  ← resets the 5s heartbeat timer
│       Total ~1.5s, 3 heartbeats sent
│       Temporal records: ActivityTaskCompleted
│
├─ STEP 4: Wait for Restaurant Signal  ← DURABLE PAUSE
│   self._status = "waiting_for_restaurant"
│   await workflow.wait_condition(lambda: self._restaurant_confirmed, timeout=10min)
│   │
│   │  Temporal records: TimerStarted (10 min timer)
│   │  Worker suspends the workflow coroutine
│   │  Workflow is "parked" — using NO CPU, NO memory
│   │  Could stay here for minutes, hours (up to 10min timeout)
│   │
│   │  When signal arrives (from POST /api/orders/{id}/signal):
│   │    Temporal records: WorkflowExecutionSignaled
│   │    Worker wakes the workflow, calls restaurant_ready() handler
│   │    self._restaurant_confirmed = True
│   │    wait_condition evaluates → True → unblocks
│   │    Temporal records: TimerCanceled (10min timer is no longer needed)
│   │
│   └─ Continues to Step 4b
│
├─ STEP 4b: Notify Restaurant
│   self._status = "notifying_restaurant"
│   └─ execute_activity(notify_restaurant, order, timeout=10s)
│       Activity: logs + sleeps 0.5s (simulates sending to restaurant system)
│
└─ STEP 5: Send Confirmation
    self._status = "sending_confirmation"
    └─ execute_activity(send_confirmation, order, timeout=10s)
        Activity: logs + sleeps 0.5s (simulates sending SMS)

    self._status = "completed"
    return "Order ORD-... fully processed"
    Temporal records: WorkflowExecutionCompleted
```

---

## 7. Database Design Decisions

### Why keep SQLite at all? Isn't Temporal the source of truth?

Temporal stores the full event history but does **not** store your business data in a
queryable format. You cannot ask Temporal "give me all orders placed in the last 7 days
sorted by amount". You can only ask "give me the history of workflow ID X".

SQLite serves three purposes that Temporal cannot:
1. **List queries** — "give me all orders" sorted, filtered, paginated
2. **Business data storage** — item name, address, amount (not stored in Temporal)
3. **Status cache** — avoids hammering Temporal with queries; DB holds last known status

### Why sync status from Temporal to SQLite on every read?

Because Temporal is always more accurate. The workflow can advance through multiple
statuses between two API calls. By querying Temporal on each read and writing back to
SQLite, the DB stays approximately current. For a production system, you would use
Temporal's [Update with Start](https://docs.temporal.io/sending-messages#update-with-start)
or listen to workflow completion events via webhooks/polling to update the DB.

### The `temporal_workflow_id` vs `temporal_run_id`

- `workflow_id` = `"order-ORD-20240616-4821"` — the stable business identifier.
  You can always use this to find the workflow, even across retries.
- `run_id` = `"abc123-def456..."` — the specific execution. If a workflow is
  terminated and re-started, the workflow_id stays the same but the run_id changes.
  For our POC they are the same since we never re-run.

---

## 8. Error Handling Map

| Scenario | Where caught | HTTP status | Response |
|----------|-------------|-------------|----------|
| Temporal server not running | `temporal_service.get_temporal_client` → propagates | 503 | `{"error": "...", "detail": "Failed to start Temporal workflow: ..."}` |
| Workflow already started (same ID) | `temporal_service.start_order_workflow` → `WorkflowAlreadyStartedError` | — | Silently returns existing run_id |
| Workflow not found for query | `temporal_service.get_workflow_status` → `RPCError` | — | Returns `None`; service uses DB status |
| Order not found in DB | `order_service.get_order` returns `None` | 404 | `{"detail": "Order ORD-... not found"}` |
| Signal to non-existent workflow | `temporal_service.send_signal` → `Exception` | 400 | `{"detail": "Failed to send signal"}` |
| Unhandled exception anywhere | `main.py` global exception handler | 500 | `{"error": "ExceptionType", "detail": "..."}` |

**Frontend handling:**
- Network error / backend down → `ERR_NETWORK` → red banner "Cannot connect to server"
- HTTP 503 → `err.response.status === 503` → error state in OrderForm
- HTTP 404 → error state in OrderDetail page

---

## 9. Key Temporal SDK Calls Explained

### `Client.connect("localhost:7233")`
Opens a long-lived gRPC channel to the Temporal Frontend Service. This is the entry
point to all Temporal operations from client code.

### `client.start_workflow(WorkflowClass.run, args, id=..., task_queue=...)`
Sends a `StartWorkflowExecution` gRPC request. Temporal creates the workflow execution,
writes `WorkflowExecutionStarted` to the history, and puts a `WorkflowTask` on the
specified task queue. Returns a `WorkflowHandle`.

### `client.get_workflow_handle(workflow_id)`
Creates a **local** handle object — no network call. The handle is a typed reference to
a workflow execution. Subsequent operations on the handle (query, signal, result) make
gRPC calls.

### `handle.query(WorkflowClass.method_name)`
Sends a `QueryWorkflow` gRPC request. Temporal routes it to the worker currently
executing the workflow. The worker runs the query handler method on the live workflow
object and returns the result synchronously. Queries **do not** create history events.

### `handle.signal(WorkflowClass.method_name)`
Sends a `SignalWorkflowExecution` gRPC request. Temporal appends
`WorkflowExecutionSignaled` to the event history and schedules a `WorkflowTask`.
The worker processes it, running the signal handler and any subsequent workflow code.
The gRPC call returns after Temporal acknowledges receipt, not after the workflow
processes it.

### `handle.fetch_history_events()`
Returns an async iterator backed by a `GetWorkflowExecutionHistory` gRPC streaming
call. Events are streamed from Temporal's database one page at a time. This is the
"event log" — the append-only record of everything that happened in the workflow.

### `activity.heartbeat(details)`
Called from inside an activity function. Sends a `RecordActivityTaskHeartbeat` gRPC
call. Temporal resets the heartbeat timer. If this call doesn't arrive before
`heartbeat_timeout`, Temporal cancels the activity and schedules a retry.

---

## Summary: Where Temporal Enters Each Request

| HTTP Endpoint | Temporal SDK Call | gRPC Operation |
|---------------|------------------|----------------|
| `POST /api/orders` | `client.start_workflow(...)` | `StartWorkflowExecution` |
| `GET /api/orders` | `handle.query(get_status)` × N orders | `QueryWorkflow` × N |
| `GET /api/orders/{id}` | `handle.query(get_status)` + `handle.fetch_history_events()` | `QueryWorkflow` + `GetWorkflowExecutionHistory` |
| `POST /api/orders/{id}/signal` | `handle.signal(restaurant_ready)` | `SignalWorkflowExecution` |
| `GET /api/orders/{id}/status` | `handle.query(get_status)` | `QueryWorkflow` |
| `GET /api/health` | `Client.connect(...)` (reuses singleton) | (connection check only) |
