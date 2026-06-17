import ConceptLabel from './ConceptLabel'
import { formatTime } from '../utils/time'

const ACTIVITY_FRIENDLY = {
  validate_order: 'Validate Order',
  charge_payment: 'Charge Payment',
  reserve_inventory: 'Reserve Inventory',
  notify_restaurant: 'Notify Restaurant',
  send_confirmation: 'Send Confirmation',
}

function getDotColor(eventType) {
  if (!eventType) return 'bg-gray-300'
  if (eventType.includes('COMPLETED') || eventType === 'WORKFLOW_EXECUTION_STARTED') return 'bg-green-500'
  if (eventType.includes('FAILED') || eventType.includes('TIMED_OUT')) return 'bg-red-500'
  if (eventType.includes('SIGNALED')) return 'bg-purple-500'
  if (eventType.includes('TIMER')) return 'bg-teal-500'
  if (eventType.includes('STARTED') && !eventType.includes('WORKFLOW_EXECUTION_STARTED')) return 'bg-yellow-400 animate-pulse'
  return 'bg-gray-400'
}

function friendlyName(event) {
  const t = event.event_type || ''
  if (t === 'WORKFLOW_EXECUTION_STARTED') return 'Workflow Started'
  if (t === 'WORKFLOW_EXECUTION_COMPLETED') return 'Workflow Completed'
  if (t === 'WORKFLOW_EXECUTION_SIGNALED') return `Signal: ${event.signal_name || 'restaurant_ready'}`
  if (t === 'ACTIVITY_TASK_SCHEDULED') {
    const name = event.activity_name || ''
    return `Scheduled: ${ACTIVITY_FRIENDLY[name] || name}`
  }
  if (t === 'ACTIVITY_TASK_STARTED') return 'Activity Started'
  if (t === 'ACTIVITY_TASK_COMPLETED') return 'Activity Completed'
  if (t === 'ACTIVITY_TASK_FAILED') return `Activity Failed (attempt ${event.attempt || '?'})`
  if (t === 'TIMER_STARTED') return 'Durable Timer Started'
  if (t === 'TIMER_FIRED') return 'Timer Fired'
  if (t === 'TIMER_CANCELED') return 'Timer Cancelled'
  if (t.includes('WORKFLOW_TASK')) return null // skip noisy internal events
  return t.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}

const SKIP_TYPES = new Set(['WORKFLOW_TASK_SCHEDULED', 'WORKFLOW_TASK_STARTED', 'WORKFLOW_TASK_COMPLETED'])

export default function OrderTimeline({ events }) {
  const visible = (events || []).filter(e => !SKIP_TYPES.has(e.event_type))

  if (visible.length === 0) {
    return <p className="text-sm text-gray-400 py-4">No timeline events yet.</p>
  }

  return (
    <div className="relative">
      {/* vertical line */}
      <div className="absolute left-3 top-0 bottom-0 w-0.5 bg-gray-200" />

      <div className="space-y-4">
        {visible.map((event, i) => {
          const name = friendlyName(event)
          if (!name) return null
          const dotColor = getDotColor(event.event_type)
          const isRetry = event.event_type === 'ACTIVITY_TASK_FAILED'

          return (
            <div key={event.event_id ?? i} className="relative pl-10">
              {/* dot */}
              <div className={`absolute left-1.5 top-3 w-3 h-3 rounded-full border-2 border-white ${dotColor}`} />

              <div className={`bg-white border rounded-lg p-3 shadow-sm ${isRetry ? 'border-orange-300 bg-orange-50' : 'border-gray-200'}`}>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <span className="text-sm font-medium text-gray-800">{name}</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <ConceptLabel eventType={event.event_type} />
                    {event.timestamp && (
                      <span className="text-xs text-gray-400">{formatTime(event.timestamp)}</span>
                    )}
                  </div>
                </div>

                {isRetry && (
                  <p className="text-xs text-orange-700 mt-1">
                    Retry Policy: attempt {event.attempt || '?'} of 3 — Temporal will retry automatically
                  </p>
                )}

                {event.failure_message && (
                  <p className="text-xs text-red-600 mt-1 font-mono truncate">{event.failure_message}</p>
                )}

                {event.signal_name && (
                  <p className="text-xs text-purple-700 mt-1">
                    Signal received — workflow resumes from durable pause
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
