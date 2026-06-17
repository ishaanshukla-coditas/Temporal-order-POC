const CONCEPT_MAP = {
  WORKFLOW_EXECUTION_STARTED:    { label: 'Workflow Started',         color: 'bg-green-100 text-green-700' },
  ACTIVITY_TASK_SCHEDULED:       { label: 'Activity Scheduled',       color: 'bg-blue-100 text-blue-700' },
  ACTIVITY_TASK_STARTED:         { label: 'Activity Started',         color: 'bg-blue-100 text-blue-700' },
  ACTIVITY_TASK_COMPLETED:       { label: 'Activity Completed',       color: 'bg-blue-100 text-blue-700' },
  ACTIVITY_TASK_FAILED:          { label: 'Retry Policy Triggered',   color: 'bg-orange-100 text-orange-700' },
  ACTIVITY_TASK_TIMED_OUT:       { label: 'Timeout + Retry',          color: 'bg-orange-100 text-orange-700' },
  WORKFLOW_EXECUTION_SIGNALED:   { label: 'Signal Received',          color: 'bg-purple-100 text-purple-700' },
  TIMER_STARTED:                 { label: 'Durable Timer',            color: 'bg-teal-100 text-teal-700' },
  TIMER_CANCELED:                { label: 'Timer Cancelled',          color: 'bg-teal-100 text-teal-700' },
  TIMER_FIRED:                   { label: 'Timer Fired',              color: 'bg-teal-100 text-teal-700' },
  WORKFLOW_EXECUTION_COMPLETED:  { label: 'Durable Execution Complete', color: 'bg-green-100 text-green-700' },
  WORKFLOW_TASK_SCHEDULED:       { label: 'Workflow Task',            color: 'bg-gray-100 text-gray-600' },
  WORKFLOW_TASK_STARTED:         { label: 'Workflow Task',            color: 'bg-gray-100 text-gray-600' },
  WORKFLOW_TASK_COMPLETED:       { label: 'Workflow Task',            color: 'bg-gray-100 text-gray-600' },
}

export default function ConceptLabel({ eventType }) {
  const cfg = CONCEPT_MAP[eventType]
  if (!cfg) return null
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded font-medium ${cfg.color}`}>
      {cfg.label}
    </span>
  )
}
