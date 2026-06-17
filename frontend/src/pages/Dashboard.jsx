import { useState, useEffect, useCallback } from 'react'
import OrderForm from '../components/OrderForm'
import OrderGrid from '../components/OrderGrid'
import { listOrders } from '../api/orders'
import { Activity, ShoppingCart } from 'lucide-react'

export default function Dashboard() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchOrders = useCallback(async () => {
    try {
      const data = await listOrders()
      setOrders(data)
      setError(null)
    } catch (err) {
      if (err.response?.status === 503 || err.code === 'ERR_NETWORK') {
        setError('Cannot connect to server. Is the backend running?')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchOrders()
    const id = setInterval(fetchOrders, 5000)
    return () => clearInterval(id)
  }, [fetchOrders])

  const running = orders.filter(o => !['completed', 'failed'].includes(o.status)).length

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex items-center gap-6 mb-6">
        <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-2">
          <ShoppingCart size={16} className="text-gray-500" />
          <span className="text-sm text-gray-600">Total: <strong>{orders.length}</strong></span>
        </div>
        <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-2">
          <Activity size={16} className="text-blue-500 animate-pulse" />
          <span className="text-sm text-gray-600">Running: <strong className="text-blue-600">{running}</strong></span>
        </div>
        <span className="text-xs text-gray-400 ml-auto">Auto-refreshes every 5s</span>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <div className="lg:w-80 flex-shrink-0">
          <OrderForm onOrderCreated={fetchOrders} />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-gray-700 mb-3">All Orders</h2>
          <OrderGrid orders={orders} loading={loading} onRefresh={fetchOrders} />
        </div>
      </div>
    </div>
  )
}
