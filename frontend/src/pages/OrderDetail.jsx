import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getOrder, signalOrder } from '../api/orders'
import StatusBadge from '../components/StatusBadge'
import OrderTimeline from '../components/OrderTimeline'
import { ArrowLeft, Bell, RefreshCw, ExternalLink } from 'lucide-react'
import { formatDistanceToNow } from '../utils/time'

export default function OrderDetail() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const [order, setOrder] = useState(null)
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [signaling, setSignaling] = useState(false)
  const [error, setError] = useState(null)

  const fetchOrder = useCallback(async () => {
    try {
      const data = await getOrder(orderId)
      setOrder(data)
      setEvents(data.events || [])
      setError(null)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load order')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchOrder()
    const id = setInterval(fetchOrder, 3000)
    return () => clearInterval(id)
  }, [fetchOrder])

  const handleSignal = async () => {
    setSignaling(true)
    try {
      await signalOrder(orderId, 'restaurant_ready')
      await fetchOrder()
    } catch {
      alert('Failed to send signal')
    } finally {
      setSignaling(false)
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-center text-gray-400">
        <RefreshCw className="animate-spin mx-auto mb-2" size={24} />
        Loading order...
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <button onClick={() => navigate('/')} className="flex items-center gap-1 text-sm text-gray-500 mb-4">
          <ArrowLeft size={16} /> Back
        </button>
        <p className="text-red-600">{error || 'Order not found'}</p>
      </div>
    )
  }

  const isWaiting = order.status === 'waiting_for_restaurant'

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 mb-5 transition-colors"
      >
        <ArrowLeft size={16} /> Back to Dashboard
      </button>

      {/* Order summary card */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-5">
        <div className="flex items-start justify-between mb-3">
          <div>
            <p className="font-mono text-sm text-gray-500">{order.order_id}</p>
            <h1 className="text-xl font-bold text-gray-900">{order.item}</h1>
          </div>
          <StatusBadge status={order.status} />
        </div>
        <p className="text-sm text-gray-500 mb-1">{order.address}</p>
        <p className="text-lg font-bold text-green-600 mb-3">₹{order.amount.toFixed(2)}</p>
        <p className="text-xs text-gray-400">Placed {formatDistanceToNow(order.created_at)}</p>

        {isWaiting && (
          <div className="mt-4 p-3 bg-purple-50 border border-purple-200 rounded-lg">
            <p className="text-sm text-purple-700 font-medium mb-2">
              Workflow paused at a durable Signal checkpoint — waiting for restaurant confirmation.
            </p>
            <button
              onClick={handleSignal}
              disabled={signaling}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
            >
              <Bell size={14} />
              {signaling ? 'Sending Signal...' : 'Notify Restaurant Ready'}
            </button>
          </div>
        )}
      </div>

      {/* Temporal info card */}
      <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 mb-5">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Temporal Workflow Info</h3>
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-gray-500">Workflow ID</span>
            <div className="flex items-center gap-2">
              <code className="text-xs bg-white border border-gray-200 px-2 py-0.5 rounded font-mono">
                {order.temporal_workflow_id || '—'}
              </code>
              {order.temporal_workflow_id && (
                <a
                  href={`http://localhost:8233/namespaces/default/workflows/${order.temporal_workflow_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-500 hover:text-blue-700"
                  title="Open in Temporal UI"
                >
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-gray-500">Run ID</span>
            <code className="text-xs bg-white border border-gray-200 px-2 py-0.5 rounded font-mono truncate max-w-[220px]">
              {order.temporal_run_id || '—'}
            </code>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-gray-500">Current Status</span>
            <StatusBadge status={order.status} />
          </div>
        </div>
        <p className="text-xs text-gray-400 mt-3">
          Cross-reference this workflow in <a href="http://localhost:8233" target="_blank" rel="noreferrer" className="underline">Temporal Web UI ↗</a>
        </p>
      </div>

      {/* Timeline */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-gray-800">Workflow Event Timeline</h2>
          <span className="text-xs text-gray-400 flex items-center gap-1">
            <RefreshCw size={11} className="animate-spin" /> Live (3s)
          </span>
        </div>
        <OrderTimeline events={events} order={order} />
      </div>
    </div>
  )
}
