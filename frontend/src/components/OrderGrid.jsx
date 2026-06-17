import OrderCard from './OrderCard'
import { Package } from 'lucide-react'

export default function OrderGrid({ orders, loading, onRefresh }) {
  if (loading && orders.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="bg-white rounded-xl border border-gray-200 h-40 animate-pulse" />
        ))}
      </div>
    )
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-400">
        <Package size={48} className="mb-3 opacity-30" />
        <p className="text-sm">No orders yet. Place one to get started.</p>
      </div>
    )
  }

  const sorted = [...orders].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {sorted.map((order) => (
        <OrderCard key={order.order_id} order={order} onRefresh={onRefresh} />
      ))}
    </div>
  )
}
