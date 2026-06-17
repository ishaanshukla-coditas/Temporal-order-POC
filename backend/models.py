from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, Text, ForeignKey
from backend.database import Base


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, autoincrement=True)
    order_id = Column(String, unique=True, nullable=False, index=True)
    item = Column(String, nullable=False)
    address = Column(String, nullable=False)
    amount = Column(Float, nullable=False)
    status = Column(String, default="started")
    temporal_workflow_id = Column(String, nullable=True)
    temporal_run_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)



class OrderEvent(Base):
    __tablename__ = "order_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    order_id = Column(String, ForeignKey("orders.order_id"), nullable=False, index=True)
    event_type = Column(String, nullable=False)
    event_data = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
