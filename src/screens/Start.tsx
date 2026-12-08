import { useEffect, useState } from 'react'
import { APP_NAME } from '../config'
import { useStore } from '../state/store'
import { Empty } from '../components/ui'
import { timeAgo } from '../lib/format'
import { inviteCodeFromHash } from '../lib/invite'
import { useInstall } from '../lib/install'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page page-centered">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">{APP_NAME}</span>
      </div>
      {children}
    </div>
  )
}

export function Setup() {
  const store = useStore()
  return (
    <Shell>
      <h1 className="page-title">Almost there</h1>
      <p className="page-lede">
        This build has no Supabase project configured. Add <code>VITE_SUPABASE_URL</code> and{' '}
        <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>.env</code>, rebuild, and reload — or look
        around the demo first.
      </p>
      <button className="btn btn-primary btn-block" onClick={() => void store.enterDemo()}>
        Open the demo
      </button>
    </Shell>
  )
}

export function NeedsSchema() {
  const store = useStore()
  return (
    <Shell>
      <h1 className="page-title">One database step left</h1>
      <p className="page-lede">
        The app can reach your project, but the tables are not there yet. Open{' '}
        <a href="https://supabase.com/dashboard/project/_/sql/new" target="_blank" rel="noreferrer">
          the Supabase dashboard
        </a>
        , go to <strong>SQL Editor</strong>, and run the file <code>supabase/migration.sql</code> from
        this project.
      </p>
      <ol className="steps">
        <li>SQL Editor → New query</li>
        <li>Paste the whole of <code>supabase/migration.sql</code></li>
        <li>Run, then press the button below</li>
      </ol>
      <button className="btn btn-primary btn-block" onClick={() => window.location.reload()}>
        I have run it — reload
      </button>
      <button className="btn btn-quiet btn-block" onClick={() => void store.enterDemo()}>
        Look around the demo instead
      </button>
    </Shell>
  )
}

export function Fatal({ message }: { message: string | null }) {
  const store = useStore()
  return (
    <Shell>
      <h1 className="page-title">Could not connect</h1>
      <p className="page-lede">{message ?? 'The project did not answer.'}</p>
      <button className="btn btn-primary btn-block" onClick={() => window.location.reload()}>
        Try again
      </button>
      <button className="btn btn-quiet btn-block" onClick={() => void store.enterDemo()}>
        Open the demo
      </button>
    </Shell>
  )
}

export function Welcome() {
  const store = useStore()
  const app = useInstall()
  const [name, setName] = useState(store.displayName)
  const [spaceName, setSpaceName] = useState('')
  // An invite link like /#/join/3635F6EF11 opens straight into join mode with the
  // code filled in, so nobody has to be told the code separately.
  const [invited] = useState(() => inviteCodeFromHash(window.location.hash))
  const [code, setCode] = useState(invited ?? '')
  const [mode, setMode] = useState<'create' | 'join'>(invited ? 'join' : 'create')
  const [working, setWorking] = useState(false)

  // Tapping an invite link while the app is already open only changes the hash, so
  // nothing reloads and the initial state above never runs — follow it here instead.
  useEffect(() => {
    function onHashChange() {
      const next = inviteCodeFromHash(window.location.hash)
      if (!next) return
      setCode(next)
      setMode('join')
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  async function run(task: () => Promise<void>) {
    if (working) return
    setWorking(true)
    if (name.trim()) await store.setDisplayName(name.trim())
    await task()
    setWorking(false)
  }

  return (
    <Shell>
      <h1 className="page-title">Lists that stay shared</h1>
      <p className="page-lede">
        One space for you and the people you share with. Everything lands on their phone as soon as
        you change it.
      </p>

      <div className="card card-pad">
        <label className="field">
          <span className="field-label">Your name</span>
          <input
            className="input"
            value={name}
            placeholder="So they know who changed what"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </div>

      <div className="segmented" role="tablist">
        <button
          role="tab"
          aria-selected={mode === 'create'}
          className={mode === 'create' ? 'active' : ''}
          onClick={() => setMode('create')}
        >
          Start a space
        </button>
        <button
          role="tab"
          aria-selected={mode === 'join'}
          className={mode === 'join' ? 'active' : ''}
          onClick={() => setMode('join')}
        >
          Join with a code
        </button>
      </div>

      {mode === 'create' ? (
        <div className="card card-pad">
          <label className="field">
            <span className="field-label">Space name</span>
            <input
              className="input"
              value={spaceName}
              placeholder="Household, Workshop, Trip…"
              onChange={(event) => setSpaceName(event.target.value)}
            />
          </label>
          <button
            className="btn btn-primary btn-block"
            disabled={working}
            onClick={() =>
              void run(async () => {
                await store.createSpace(spaceName || 'Shared space')
              })
            }
          >
            {working ? 'Setting up…' : 'Create space'}
          </button>
        </div>
      ) : (
        <div className="card card-pad">
          <label className="field">
            <span className="field-label">Invite code</span>
            <input
              className="input input-code"
              value={code}
              placeholder="ABCD1234EF"
              autoCapitalize="characters"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <span className="field-hint">
              {invited
                ? 'The invite link filled this in — add your name and join.'
                : 'Ask whoever set up the space for the code.'}
            </span>
          </label>
          <button
            className="btn btn-primary btn-block"
            disabled={working || code.trim().length < 6}
            onClick={() =>
              void run(async () => {
                await store.joinSpace(code)
                // Drop the code from the address bar so a reload does not re-join.
                if (inviteCodeFromHash(window.location.hash)) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search)
                }
              })
            }
          >
            {working ? 'Joining…' : 'Join space'}
          </button>
        </div>
      )}

      {/* Installing is a home-screen install from this page — one tap where the
          browser offers it, the share sheet on an iPhone. */}
      {app.canPrompt ? (
        <button className="btn btn-quiet btn-block" onClick={() => void app.install()}>
          Install Relay on this phone
        </button>
      ) : app.installed ? (
        <p className="quiet">Installed — Relay is on your home screen now.</p>
      ) : app.hint ? (
        <p className="quiet">{app.hint}</p>
      ) : null}
    </Shell>
  )
}

export function SpacePicker() {
  const store = useStore()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')

  return (
    <div className="page">
      <header className="simple-header">
        <h1>Your spaces</h1>
        <button className="btn btn-small" onClick={() => setCreating(true)}>
          New
        </button>
      </header>

      {store.spaces.length === 0 ? (
        <Empty icon="◎" title="No spaces yet" hint="Create one, or join with a code." />
      ) : (
        <ul className="list-plain">
          {store.spaces.map((space) => (
            <li key={space.id}>
              <button className="row-card" onClick={() => void store.openSpace(space.id)}>
                <span className="row-card-title">{space.name}</span>
                <span className="row-card-meta">since {timeAgo(space.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {creating ? (
        <div className="card card-pad">
          <label className="field">
            <span className="field-label">Space name</span>
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <button
            className="btn btn-primary btn-block"
            onClick={() => {
              void store.createSpace(name || 'Shared space')
              setCreating(false)
            }}
          >
            Create
          </button>
        </div>
      ) : null}
    </div>
  )
}
