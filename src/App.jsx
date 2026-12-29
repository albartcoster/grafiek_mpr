import { useMemo, useState } from 'react'
import * as d3 from 'd3'
import LactationChart, { METRICS } from './LactationChart.jsx'
import './App.css'

const API_BASE = 'https://dashboard.costeranalytics.nl/postgrest'

const monthsBefore = (iso, months) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setMonth(d.getMonth() - months)
  return d.toISOString().slice(0, 10)
}

const buttonStyle = (active) => ({
  padding: '6px 14px',
  cursor: 'pointer',
  border: '1px solid #888',
  borderRadius: 6,
  background: active ? '#333' : 'transparent',
  color: active ? '#fff' : 'inherit',
})

function App() {
  const [username, setUsername] = useState('')
  const [data, setData] = useState(null)
  const [loginError, setLoginError] = useState('')
  const [loading, setLoading] = useState(false)
  const [metric, setMetric] = useState('production')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [cowId, setCowId] = useState(null)

  const [minDate, maxDate] = useMemo(
    () => data ? d3.extent(data, (d) => d.date_time) : ['', ''],
    [data],
  )

  const presets = useMemo(() => {
    if (!data) return []
    return [
      { label: 'All', from: minDate },
      { label: 'Last 12 months', from: monthsBefore(maxDate, 12) },
      { label: 'Last 6 months', from: monthsBefore(maxDate, 6) },
      { label: 'Last 3 months', from: monthsBefore(maxDate, 3) },
    ]
  }, [data, minDate, maxDate])

  const filtered = useMemo(
    () => data ? data.filter((d) => d.date_time >= from && d.date_time <= to) : [],
    [data, from, to],
  )

  const cowTests = useMemo(
    () => filtered.filter((d) => d.pedigree_id === cowId),
    [filtered, cowId],
  )

  const login = async (event) => {
    event.preventDefault()
    const cleanUsername = username.trim()
    if (!cleanUsername) return

    setLoading(true)
    setLoginError('')

    try {
      const loginResponse = await fetch(`${API_BASE}/rpc/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername }),
      })
      const loginBody = await loginResponse.text()
      if (!loginResponse.ok) {
        if (loginResponse.status === 401) {
          throw new Error('Gebruiker niet gevonden.')
        }
        throw new Error(loginBody || `Login mislukt (${loginResponse.status})`)
      }

      const dataResponse = await fetch(`${API_BASE}/milk_controls`, {
        headers: { 'X-Token': loginBody },
      })
      if (!dataResponse.ok) {
        throw new Error(`Could not load milk controls (${dataResponse.status})`)
      }

      const receivedData = await dataResponse.json()
      if (!Array.isArray(receivedData)) {
        throw new Error('The milk_controls response was not a data array.')
      }

      const dates = d3.extent(receivedData, (d) => d.date_time)
      if (!dates[0] || !dates[1]) {
        throw new Error('The milk_controls response contains no date_time values.')
      }

      setData(receivedData)
      setFrom(dates[0])
      setTo(dates[1])
      setCowId(null)
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Could not connect to PostgREST.')
    } finally {
      setLoading(false)
    }
  }

  if (!data) {
    return (
      <main style={{ padding: '1rem', maxWidth: 420 }}>
        <h1>Milk control data</h1>
        <form onSubmit={login} style={{ display: 'grid', gap: 10 }}>
          <label>
            Gebruikersnaam
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoFocus
              required
              style={{ display: 'block', marginTop: 6, width: '100%', boxSizing: 'border-box', padding: 8 }}
            />
          </label>
          <button type="submit" disabled={loading} style={buttonStyle(false)}>
            {loading ? 'Bezig…' : 'Inloggen'}
          </button>
        </form>
        {loginError && <p role="alert" style={{ color: 'tomato' }}>{loginError}</p>}
      </main>
    )
  }

  return (
    <main style={{ padding: '1rem' }}>
      <h1>{METRICS[metric].label} by days in milk</h1>

      <div role="group" aria-label="Select measurement" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {Object.entries(METRICS).map(([key, { label }]) => (
          <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)} style={buttonStyle(metric === key)}>
            {label}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Select date range" style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setFrom(p.from)
              setTo(maxDate)
            }}
            style={buttonStyle(from === p.from && to === maxDate)}
          >
            {p.label}
          </button>
        ))}
        <label>
          From{' '}
          <input type="date" value={from} min={minDate} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </label>
        <label>
          to{' '}
          <input type="date" value={to} min={from} max={maxDate} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </label>
      </div>

      <p>
        {filtered.length} test-day records
        {cowId == null ? ' · click a dot to select a cow' : ''}
      </p>
      {cowId != null && (
        <p>
          <strong>Cow {cowId}</strong>: {cowTests.length} test days in this range
          <button type="button" onClick={() => setCowId(null)} style={{ ...buttonStyle(false), marginLeft: 12 }}>
            Clear selection
          </button>
        </p>
      )}
      <LactationChart data={filtered} metric={metric} selectedId={cowId} onSelect={setCowId} />
    </main>
  )
}

export default App
