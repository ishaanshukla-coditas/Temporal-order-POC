# Temporal Order Processing POC

A full-stack demonstration of Temporal's core durability primitives — workflows,
activities, retry policies, signals, queries, heartbeats, and durable timers —
built with FastAPI + React. Place an order in the UI and watch every Temporal
concept fire in real time.

---

## What this project demonstrates

| Temporal Concept | What you see in the UI |
|---|---|
| **Durable Workflow** | Every order creates a persistent execution that survives crashes |
| **Activity** | 5 sequential steps, each recorded in Temporal's event history |
| **Retry Policy** | Payment fails ~30% of the time — Temporal auto-retries with backoff |
| **Signal** | "Notify Restaurant Ready" button sends a live signal into the running workflow |
| **Query** | Dashboard polls live workflow status every 5 s without affecting execution |
| **Heartbeat** | Inventory reservation sends heartbeats to prove it's still alive |
| **Durable Timer** | 10-minute timeout while the workflow waits for the restaurant signal |

---

## Architecture

```
┌───────────────────────────────────────────────────────────────────┐
│                    BROWSER  :5173 / :3000                         │
│              React + Vite (Tailwind, Axios, React Router)         │
│                                                                   │
│  Dashboard     → polls GET /api/orders every 5 s                  │
│  OrderDetail   → polls GET /api/orders/{id} every 3 s             │
│  OrderForm     → POST /api/orders on submit                       │
│  OrderCard     → POST /api/orders/{id}/signal on button click     │
└──────────────────────────┬────────────────────────────────────────┘
                           │  HTTP (Vite proxy dev / nginx prod)
                           ▼
┌───────────────────────────────────────────────────────────────────┐
│                  FASTAPI BACKEND  :8000                           │
│                                                                   │
│  routers/ ──► services/order_service.py ──► SQLite (orders.db)   │
│                        │                                          │
│                        └──► services/temporal_service.py         │
└──────────────────────────┬────────────────────────────────────────┘
                           │  gRPC :7233
                           ▼
┌───────────────────────────────────────────────────────────────────┐
│               TEMPORAL SERVER  :7233  ·  Web UI :8233             │
│                                                                   │
│  Stores event history, manages task queues, handles retry logic,  │
│  durable timers, signal routing, and workflow state.              │
└──────────────────────────┬────────────────────────────────────────┘
                           │  gRPC :7233  (worker long-polls)
                           ▼
┌───────────────────────────────────────────────────────────────────┐
│                      WORKER  worker.py                            │
│                                                                   │
│  Registers: OrderWorkflow + 5 Activities                          │
│  Polls queue "order-processing-queue"                             │
│  Executes all workflow and activity code                          │
└───────────────────────────────────────────────────────────────────┘
```

**Key distinction:** FastAPI is a Temporal *client* (starts workflows, sends signals,
queries status). The Worker is the Temporal *executor* (runs workflow + activity code).
They are separate processes and never share memory.

---

## Tech stack

| Layer | Technology |
|---|---|
| Workflow engine | [Temporal](https://temporal.io) (Python SDK `temporalio`) |
| Backend API | [FastAPI](https://fastapi.tiangolo.com) + Uvicorn |
| Database | SQLite (local) / PostgreSQL (Docker) |
| ORM | SQLAlchemy 2.0 |
| Frontend | React 18 + Vite + Tailwind CSS |
| HTTP client | Axios |
| Package manager | [uv](https://docs.astral.sh/uv/) |
| Containers | Docker + Docker Compose |

---

## Project structure

```
Temporal_POC/
│
├── activities/                      # Temporal activity functions
│   ├── validate_order.py            # Step 1: validates item + address fields
│   ├── charge_payment.py            # Step 2: ~30% random failure → triggers retry demo
│   ├── reserve_inventory.py         # Step 3: heartbeat-based long-running activity
│   ├── notify_restaurant.py         # Step 4b: runs after restaurant signal received
│   └── send_confirmation.py         # Step 5: final confirmation, workflow completes
│
├── workflows/
│   └── order_workflow.py            # Durable workflow: signal + query + retry + timer
│
├── backend/
│   ├── config.py                    # All settings loaded from environment / .env
│   ├── main.py                      # FastAPI app, CORS middleware, lifespan startup
│   ├── database.py                  # SQLAlchemy engine + session factory
│   ├── models.py                    # Order + OrderEvent ORM models
│   ├── schemas.py                   # Pydantic request / response schemas
│   ├── routers/
│   │   ├── orders.py                # GET/POST /api/orders/* route handlers
│   │   └── health.py                # GET /api/health — Temporal connection check
│   └── services/
│       ├── temporal_service.py      # ALL Temporal SDK calls live here (anti-corruption layer)
│       └── order_service.py         # Business logic: SQLite reads/writes + Temporal calls
│
├── frontend/
│   └── src/
│       ├── api/orders.js            # All Axios API calls
│       ├── pages/
│       │   ├── Dashboard.jsx        # Order list + place order form
│       │   └── OrderDetail.jsx      # Live timeline + signal button
│       ├── components/
│       │   ├── OrderForm.jsx        # Place order form with quick-fill suggestions
│       │   ├── OrderCard.jsx        # Card with status badge + signal button
│       │   ├── OrderGrid.jsx        # Responsive grid of order cards
│       │   ├── OrderTimeline.jsx    # Temporal event history visualizer
│       │   ├── StatusBadge.jsx      # Color-coded workflow status pill
│       │   ├── ConceptLabel.jsx     # Labels that name the Temporal concept per event
│       │   └── Navbar.jsx           # Top nav with link to Temporal Web UI
│       └── utils/time.js            # UTC-safe date formatting helpers
│
├── worker.py                        # Temporal worker entry point (run separately)
├── pyproject.toml                   # Python dependencies (managed by uv)
├── .env.example                     # Copy to .env for local config
├── Dockerfile.backend               # Multi-stage build for FastAPI backend
├── Dockerfile.worker                # Multi-stage build for Temporal worker
├── Dockerfile.frontend              # Node build → nginx serve
├── docker-compose.yml               # Full stack: postgres + temporal + backend + worker + frontend
├── nginx.conf                       # Reverse proxy: /api → backend, SPA fallback
└── DOCUMENTATION.md                 # Deep-dive: every request flow, every SDK call explained
```

---

## Quick start (local dev)

### Prerequisites

| Tool | Version | Install |
|---|---|---|
| Python | 3.12+ | via `uv` automatically |
| Node.js | 18+ | [nodejs.org](https://nodejs.org) |
| uv | latest | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Temporal CLI | latest | [docs.temporal.io/cli](https://docs.temporal.io/cli) |

### 1. Clone and configure

```bash
git clone <repo-url>
cd Temporal_POC
cp .env.example .env
```

### 2. Install dependencies

```bash
# Python dependencies
uv sync

# Node dependencies
cd frontend && npm install && cd ..
```

### 3. Run (4 terminals)

**Terminal 1 — Temporal server**
```bash
temporal server start-dev --db-filename temporal-dev.db
```

**Terminal 2 — Temporal worker**
```bash
uv run python worker.py
```

**Terminal 3 — FastAPI backend**
```bash
uv run uvicorn backend.main:app --reload --port 8000
```

**Terminal 4 — React frontend**
```bash
cd frontend && npm run dev
```

### 4. Open

| Service | URL |
|---|---|
| App UI | http://localhost:5173 |
| Temporal Web UI | http://localhost:8233 |
| API docs | http://localhost:8000/docs |

---

## Docker deployment (one command)

```bash
docker compose up --build
```

| Service | URL |
|---|---|
| App UI | http://localhost:3000 |
| Temporal Web UI | http://localhost:8233 |
| FastAPI backend | http://localhost:8000 |

To stop and remove volumes:
```bash
docker compose down -v
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `TEMPORAL_HOST` | `localhost:7233` | Temporal server gRPC address |
| `TEMPORAL_TASK_QUEUE` | `order-processing-queue` | Task queue name shared by backend and worker |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `DATABASE_URL` | `sqlite:///./orders.db` | SQLAlchemy connection string |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed origins for FastAPI CORS |
| `PAYMENT_FAILURE_RATE` | `0.3` | Probability (0.0–1.0) that `charge_payment` fails — set to `0` to disable retries, `1` to always fail |

---

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Returns Temporal connection status |
| `POST` | `/api/orders` | Place order — creates DB row and starts Temporal workflow |
| `GET` | `/api/orders` | List all orders with live Temporal status synced |
| `GET` | `/api/orders/{id}` | Order detail + full Temporal event history |
| `POST` | `/api/orders/{id}/signal` | Send a signal into the running workflow |
| `GET` | `/api/orders/{id}/status` | Live status query (DB status + Temporal query result) |

Request body for `POST /api/orders`:
```json
{ "item": "Paneer Butter Masala", "address": "123 MG Road", "amount": 350.0 }
```

Request body for `POST /api/orders/{id}/signal`:
```json
{ "signal_name": "restaurant_ready" }
```

---

## Demoing each Temporal concept

### Durable Workflow
1. Place any order — a new `OrderWorkflow` execution starts.
2. Open Temporal Web UI → Workflows. Find the `order-ORD-*` entry.
3. The workflow persists in Temporal's database. Kill the worker mid-run, restart it —
   the workflow resumes exactly where it left off.
   > **Code:** `workflows/order_workflow.py` → `@workflow.defn class OrderWorkflow`

### Retry Policy
1. Place an order. Watch the timeline on the Order Detail page.
2. You will see `ACTIVITY_TASK_FAILED` events (red dots) for `charge_payment`,
   followed by `TIMER_STARTED / TIMER_FIRED` (retry backoff), then a new
   `ACTIVITY_TASK_SCHEDULED` for the retry.
3. Set `PAYMENT_FAILURE_RATE=1.0` in `.env` to force exhausting all 3 attempts.
   > **Code:** `activities/charge_payment.py`, `workflows/order_workflow.py` → `RetryPolicy`

### Signal
1. Place an order and wait for its status badge to show **"Waiting for Restaurant"** (purple).
2. Click the **"Notify Restaurant Ready"** button on the card or detail page.
3. The workflow immediately resumes from its durable pause.
   > **Code:** `workflows/order_workflow.py` → `@workflow.signal async def restaurant_ready`
   > **API call:** `backend/services/temporal_service.py` → `handle.signal(...)`

### Query
1. Place an order. Notice the status badge on the Dashboard updates in real time.
2. The Dashboard polls `GET /api/orders` every 5 s. For each running order, the backend
   calls `handle.query(OrderWorkflow.get_status)` — a live read with no history event created.
   > **Code:** `workflows/order_workflow.py` → `@workflow.query def get_status`
   > **API call:** `backend/services/temporal_service.py` → `handle.query(...)`

### Heartbeat
1. Watch the worker terminal during the "Reserving Inventory" step.
2. You will see 3 heartbeat log lines (`reserve_inventory heartbeat | step=1/3` etc.).
3. If the worker crashes between heartbeats, Temporal cancels the activity and retries it.
   > **Code:** `activities/reserve_inventory.py` → `activity.heartbeat(...)`

### Durable Timer
1. While an order is in "Waiting for Restaurant" state, open Temporal Web UI → the workflow.
2. In the event history you will see `TIMER_STARTED` with a 10-minute duration.
3. If you don't click the signal within 10 minutes, the timer fires and the workflow
   continues (or fails gracefully if you add timeout handling).
   > **Code:** `workflows/order_workflow.py` → `workflow.wait_condition(..., timeout=timedelta(minutes=10))`

---

## Where to find each concept in the code

| Concept | File | Line / symbol |
|---|---|---|
| Workflow definition | `workflows/order_workflow.py` | `@workflow.defn class OrderWorkflow` |
| Retry policy | `workflows/order_workflow.py` | `RetryPolicy(...)` |
| Signal handler | `workflows/order_workflow.py` | `@workflow.signal async def restaurant_ready` |
| Query handler | `workflows/order_workflow.py` | `@workflow.query def get_status` |
| Durable timer | `workflows/order_workflow.py` | `workflow.wait_condition(..., timeout=...)` |
| Activity — validate | `activities/validate_order.py` | `@activity.defn async def validate_order` |
| Activity — payment | `activities/charge_payment.py` | `@activity.defn async def charge_payment` |
| Heartbeat | `activities/reserve_inventory.py` | `activity.heartbeat(...)` |
| Start workflow | `backend/services/temporal_service.py` | `client.start_workflow(...)` |
| Send signal | `backend/services/temporal_service.py` | `handle.signal(...)` |
| Query workflow | `backend/services/temporal_service.py` | `handle.query(...)` |
| Fetch history | `backend/services/temporal_service.py` | `handle.fetch_history_events()` |
| Worker registration | `worker.py` | `Worker(client, task_queue=..., workflows=[...], activities=[...])` |

---

See `DOCUMENTATION.md` for the complete request-to-response flow for every API endpoint,
including the exact gRPC calls made to Temporal at each step.
