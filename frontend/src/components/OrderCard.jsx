import { useNavigate } from 'react-router-dom'
import { formatDistanceToNow } from '../utils/time'
import StatusBadge from './StatusBadge'
import { Bell, Clock, MapPin } from 'lucide-react'
import { signalOrder } from '../api/orders'

export default function OrderCard({ order, onRefresh }) {
  const navigate = useNavigate()
  const isWaiting = order.status === 'waiting_for_restaurant'

  const handleSignal = async (e) => {
    e.stopPropagation()
    try {
      await signalOrder(order.order_id, 'restaurant_ready')
      onRefresh?.()
    } catch {
      alert('Failed to send signal')
    }
  }

  return (
    <div
      onClick={() => navigate(`/orders/${order.order_id}`)}
      className="bg-white rounded-xl border border-gray-200 shadow-sm hover:shadow-md hover:scale-[1.015] transition-all cursor-pointer overflow-hidden"
    >
      {isWaiting && (
        <div className="bg-purple-50 border-b border-purple-200 px-4 py-2 flex items-center gap-2">
          <span className="w-2 h-2 bg-purple-500 rounded-full animate-pulse" />
          <span className="text-xs font-medium text-purple-700">
            Signal: workflow paused durably — waiting for restaurant
          </span>
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between mb-3">
          <span className="font-bold text-sm text-gray-800 font-mono">{order.order_id}</span>
          <StatusBadge status={order.status} />
        </div>

        <p className="text-base font-semibold text-gray-900 mb-1">{order.item}</p>

        <div className="flex items-center gap-1 text-xs text-gray-500 mb-1">
          <MapPin size={11} />
          <span className="truncate">{order.address}</span>
        </div>

        <p className="text-sm font-bold text-green-600 mb-3">₹{order.amount.toFixed(2)}</p>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 text-xs text-gray-400">
            <Clock size={11} />
            {formatDistanceToNow(order.created_at)}
          </div>

          {isWaiting && (
            <button
              onClick={handleSignal}
              className="flex items-center gap-1 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <Bell size={12} />
              Notify Ready
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
