import { Link } from 'react-router-dom'
import { Zap, ExternalLink } from 'lucide-react'

export default function Navbar() {
  return (
    <nav className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
      <Link to="/" className="flex items-center gap-2 font-bold text-lg text-gray-900">
        <Zap className="text-blue-600" size={22} />
        Temporal Order POC
      </Link>
      <a
        href="http://localhost:8233"
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800"
      >
        Temporal UI <ExternalLink size={14} />
      </a>
    </nav>
  )
}
