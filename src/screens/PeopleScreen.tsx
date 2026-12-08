import { useState } from 'react'
import { Avatar } from '../components/ui'
import { isOnline, timeAgo, timeUntil } from '../lib/format'
import { useStore } from '../state/store'
import { inviteLink } from '../lib/invite'
import type { Invite } from '../lib/types'

export function PeopleScreen() {
  const store = useStore()
  const [invite, setInvite] = useState<Invite | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)

  const me = store.members.find((member) => member.user_id === store.userId)

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="screen">
      <ul className="member-list">
        {store.members.map((member, index) => (
          <li key={member.user_id} className="member-row">
            <Avatar name={member.display_name} online={isOnline(member.last_seen_at)} tone={index} />
            <span className="member-main">
              <span className="member-name">
                {member.display_name ?? 'Unnamed device'}
                {member.user_id === store.userId ? ' (you)' : ''}
              </span>
              <span className="member-meta">
                {member.role === 'owner' ? 'Owner · ' : ''}
                {isOnline(member.last_seen_at) ? 'here now' : `seen ${timeAgo(member.last_seen_at)}`}
              </span>
            </span>
            {member.user_id !== store.userId ? (
              confirming === member.user_id ? (
                <button
                  className="btn btn-danger btn-small"
                  onClick={() => {
                    void store.removeMember(member.user_id)
                    setConfirming(null)
                  }}
                >
                  Confirm
                </button>
              ) : (
                <button className="btn btn-quiet btn-small" onClick={() => setConfirming(member.user_id)}>
                  Remove
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>

      <div className="card card-pad">
        <h2 className="card-title">Invite someone</h2>
        <p className="quiet">
          One link lets another device join this space — it carries the code, so nothing needs
          typing. It expires after seven days and can be used up to twenty times.
        </p>
        {invite ? (
          <>
            <button
              className="invite-code"
              onClick={() => void copy(inviteLink(window.location.origin, invite.code))}
            >
              {invite.code}
            </button>
            <p className="quiet">
              {copied ? 'Invite link copied to the clipboard.' : 'Tap the code to copy the invite link.'}{' '}
              {timeUntil(invite.expires_at) === 'expired'
                ? 'This code has expired.'
                : `Expires ${timeUntil(invite.expires_at)}.`}
            </p>
          </>
        ) : (
          <button
            className="btn btn-primary btn-block"
            onClick={() => void store.makeInvite().then(setInvite)}
          >
            Create a code
          </button>
        )}
      </div>

      {me && me.role !== 'owner' ? (
        <button className="btn btn-quiet btn-block" onClick={() => void store.removeMember(store.userId)}>
          Leave this space
        </button>
      ) : null}

      <p className="quiet footnote">
        Removing someone takes their access away on the spot. Their name stays on what they edited.
      </p>
    </div>
  )
}
