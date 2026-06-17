import os
from dotenv import load_dotenv

load_dotenv()

# ── Temporal ──────────────────────────────────────────────────────────
TEMPORAL_HOST: str = os.getenv("TEMPORAL_HOST", "localhost:7233")
TEMPORAL_TASK_QUEUE: str = os.getenv("TEMPORAL_TASK_QUEUE", "order-processing-queue")
TEMPORAL_NAMESPACE: str = os.getenv("TEMPORAL_NAMESPACE", "default")

# ── Database ──────────────────────────────────────────────────────────
DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./orders.db")

# ── API ───────────────────────────────────────────────────────────────
CORS_ORIGINS: list[str] = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173"
).split(",")
API_TITLE: str = "Temporal Order POC"

# ── Demo settings ─────────────────────────────────────────────────────
# Probability that charge_payment fails (triggers Temporal retry demo).
PAYMENT_FAILURE_RATE: float = float(os.getenv("PAYMENT_FAILURE_RATE", "0.3"))
