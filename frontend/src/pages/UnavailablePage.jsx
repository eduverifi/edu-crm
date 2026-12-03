import { Construction } from 'lucide-react'

export default function UnavailablePage({ title, requirements }) {
  return (
    <div className="unavailable-panel">
      <div className="unavailable-icon"><Construction size={24} /></div>
      <p className="eyebrow">BACKEND INTEGRATION REQUIRED</p>
      <h1>{title}</h1>
      <p className="muted-copy">This area is intentionally not populated with mock records. The current backend does not expose the data and permissions needed to implement it safely.</p>
      <ul>
        {requirements.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  )
}
