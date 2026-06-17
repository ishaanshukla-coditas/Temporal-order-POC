const STATUS_CONFIG = {
  started:                  { color: 'bg-gray-100 text-gray-700',   dot: 'bg-gray-400',   label: 'Started' },
  validating_order:         { color: 'bg-blue-100 text-blue-700',   dot: 'bg-blue-500',   label: 'Validating' },
  charging_payment:         { color: 'bg-yellow-100 text-yellow-700', dot: 'bg-yellow-500', label: 'Charging Payment' },
  reserving_inventory:      { color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500', label: 'Reserving Inventory' },
  waiting_for_restaurant:   { color: 'bg-purple-100 text-purple-700', dot: 'bg-purple-500', label: 'Waiting for Restaurant', pulse: true },
  notifying_restaurant:     { color: 'bg-teal-100 text-teal-700',   dot: 'bg-teal-500',   label: 'Notifying Restaurant' },
  sending_confirmation:     { color: 'bg-teal-100 text-teal-700',   dot: 'bg-teal-500',   label: 'Sending Confirmation' },
  completed:                { color: 'bg-green-100 text-green-700', dot: 'bg-green-500',  label: 'Completed' },
  failed:                   { color: 'bg-red-100 text-red-700',     dot: 'bg-red-500',    label: 'Failed' },
}

export default function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || { color: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400', label: status }
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${cfg.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${cfg.pulse ? 'animate-pulse' : ''}`} />
      {cfg.label}
    </span>
  )
}
