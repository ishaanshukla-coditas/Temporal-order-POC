import { useState } from 'react'
import { ShoppingBag, Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import { createOrder } from '../api/orders'

const SUGGESTIONS = [
  'Paneer Butter Masala',
  'Dal Makhani',
  'Masala Dosa',
  'Chicken Biryani',
]

const INITIAL = { item: '', address: '', amount: '' }

export default function OrderForm({ onOrderCreated }) {
  const [form, setForm] = useState(INITIAL)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)
  const [error, setError] = useState(null)

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 4000)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    if (!form.item || !form.address || !form.amount || Number(form.amount) <= 0) {
      setError('All fields are required and amount must be > 0')
      return
    }
    setLoading(true)
    try {
      const order = await createOrder({ ...form, amount: Number(form.amount) })
      showToast(`Order ${order.order_id} placed!`)
      setForm(INITIAL)
      onOrderCreated?.()
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to place order'
      if (err.response?.status === 503) {
        setError('Temporal server not running. Start it first.')
      } else {
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-5">
        <ShoppingBag className="text-blue-600" size={20} />
        <h2 className="font-semibold text-gray-800 text-lg">Place New Order</h2>
      </div>

      {toast && (
        <div className={`flex items-center gap-2 mb-4 p-3 rounded-lg text-sm ${
          toast.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
        }`}>
          <CheckCircle size={16} />
          {toast.msg}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 mb-4 p-3 rounded-lg text-sm bg-red-50 text-red-700">
          <AlertCircle size={16} />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Item Name</label>
          <input
            type="text"
            value={form.item}
            onChange={set('item')}
            placeholder="What would you like?"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="flex flex-wrap gap-1 mt-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setForm((f) => ({ ...f, item: s }))}
                className="text-xs px-2 py-1 bg-gray-100 hover:bg-blue-50 hover:text-blue-700 rounded text-gray-600 transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Delivery Address</label>
          <input
            type="text"
            value={form.address}
            onChange={set('address')}
            placeholder="Enter delivery address"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Amount (₹)</label>
          <input
            type="number"
            value={form.amount}
            onChange={set('amount')}
            placeholder="0"
            min="1"
            step="0.01"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium py-2.5 rounded-lg flex items-center justify-center gap-2 transition-colors"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Placing Order...
            </>
          ) : (
            'Place Order'
          )}
        </button>
      </form>

      <p className="mt-4 text-xs text-gray-400 text-center">
        Payment has 30% random failure chance — watch Temporal auto-retry in the timeline.
      </p>
    </div>
  )
}
