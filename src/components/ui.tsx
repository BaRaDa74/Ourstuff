import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { initials } from '../lib/format'
import { useStore } from '../state/store'

export function Sheet({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    document.body.classList.add('sheet-open')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('sheet-open')
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="sheet-layer">
      <button className="sheet-backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title ?? 'Details'}>
        <div className="sheet-grip" />
        {title ? <h2 className="sheet-title">{title}</h2> : null}
        <div className="sheet-body">{children}</div>
        {footer ? <div className="sheet-footer">{footer}</div> : null}
      </div>
    </div>
  )
}

export function Avatar({
  name,
  online,
  tone,
}: {
  name: string | null | undefined
  online?: boolean
  tone?: number
}) {
  const style = tone === undefined ? undefined : ({ '--tone': String(tone % 5) } as CSSProperties)
  return (
    <span className={`avatar${online ? ' avatar-online' : ''}`} style={style}>
      {initials(name)}
    </span>
  )
}

export function Empty({
  icon,
  title,
  hint,
  action,
}: {
  icon: string
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">
        {icon}
      </div>
      <p className="empty-title">{title}</p>
      {hint ? <p className="empty-hint">{hint}</p> : null}
      {action}
    </div>
  )
}

export function SyncChip() {
  const store = useStore()

  if (store.demo) return <span className="chip chip-demo">Demo</span>
  if (store.blocked) return <span className="chip chip-warn">Offline</span>
  if (store.pending > 0) {
    return (
      <span className="chip chip-warn">
        {store.pending} to send
      </span>
    )
  }
  return (
    <span className="chip chip-ok">
      <span className="dot" aria-hidden="true" />
      Synced
    </span>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}
