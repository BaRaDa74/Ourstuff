import { useState } from 'react'
import { SUPABASE_URL } from '../config'
import { timeAgo } from '../lib/format'
import { useStore } from '../state/store'

export function SettingsScreen({ onSwitchSpace }: { onSwitchSpace?: () => void }) {
  const store = useStore()
  const [spaceName, setSpaceName] = useState(store.space?.name ?? '')
  const [name, setName] = useState(store.displayName)
  const [confirmForget, setConfirmForget] = useState(false)

  return (
    <div className="screen">
      <label className="field">
        <span className="field-label">Space name</span>
        <input
          className="input"
          value={spaceName}
          onChange={(event) => setSpaceName(event.target.value)}
          onBlur={() => {
            if (spaceName.trim() && spaceName !== store.space?.name) void store.renameSpace(spaceName)
          }}
        />
      </label>

      <label className="field">
        <span className="field-label">Your name</span>
        <input
          className="input"
          value={name}
          placeholder="Shown next to what you change"
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (name.trim() && name !== store.displayName) void store.setDisplayName(name)
          }}
        />
      </label>

      <div className="card card-pad">
        <h2 className="card-title">Sync</h2>
        <dl className="facts">
          <div>
            <dt>Waiting to send</dt>
            <dd>{store.pending}</dd>
          </div>
          <div>
            <dt>Last sync</dt>
            <dd>{store.lastSync ? timeAgo(new Date(store.lastSync).toISOString()) : 'not yet'}</dd>
          </div>
          <div>
            <dt>Project</dt>
            <dd className="mono">{SUPABASE_URL.replace('https://', '')}</dd>
          </div>
        </dl>
        <button className="btn btn-primary btn-block" onClick={() => void store.syncNow()}>
          Sync now
        </button>
      </div>

      <div className="card card-pad">
        <h2 className="card-title">Spaces</h2>
        <p className="quiet">
          A space holds its own lists, notes and files. Switch to another one, or start a second for a
          different group of people.
        </p>
        <button className="btn btn-quiet btn-block" onClick={onSwitchSpace}>
          Switch space
        </button>
      </div>

      <div className="card card-pad">
        <h2 className="card-title">This device</h2>
        <p className="quiet">
          This browser holds its own anonymous identity, so there is no password to remember. Forgetting
          it removes the device from the space; you can rejoin with an invite code. Your lists stay put.
        </p>
        {confirmForget ? (
          <button className="btn btn-danger btn-block" onClick={() => void store.forgetDevice()}>
            Yes, forget this device
          </button>
        ) : (
          <button className="btn btn-quiet btn-block" onClick={() => setConfirmForget(true)}>
            Forget this device
          </button>
        )}
      </div>

      <p className="quiet footnote">
        Relay keeps its data in your Supabase project. Access is enforced by row level security: a
        device that is not a member of this space cannot read any of it.
      </p>
    </div>
  )
}
