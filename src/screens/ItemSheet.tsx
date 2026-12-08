import { useEffect, useState } from 'react'
import { Sheet } from '../components/ui'
import { bytes, timeAgo } from '../lib/format'
import { useStore } from '../state/store'
import type { Item, List } from '../lib/types'

export function ItemSheet({
  item,
  list,
  onClose,
}: {
  item: Item | null
  list: List | null
  onClose: () => void
}) {
  const store = useStore()
  const [title, setTitle] = useState('')

  useEffect(() => {
    setTitle(item?.title ?? '')
  }, [item?.id, item?.title])

  if (!item || !list) return <Sheet open={false} onClose={onClose}>{null}</Sheet>

  const attachments = store.files.filter((file) => file.item_id === item.id && !file.deleted_at)
  const author = store.members.find((member) => member.user_id === item.updated_by)

  return (
    <Sheet open title="Item" onClose={onClose}>
      <div className="item-sheet-head">
        <button
          className={`check check-large${item.done ? ' check-on' : ''}`}
          onClick={() => store.toggleItem(item.id)}
          aria-pressed={item.done}
          aria-label="Toggle done"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <input
          className="input input-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (title.trim() && title !== item.title) store.patchItem(item.id, { title: title.trim() })
          }}
        />
      </div>

      {list.columns.map((column) => {
        const value = item.data[column.key]
        return (
          <label className="field" key={column.key}>
            <span className="field-label">{column.label}</span>
            {column.type === 'check' ? (
              <button
                className={`btn btn-small${value ? ' btn-primary' : ''}`}
                onClick={() => store.patchItem(item.id, { data: { ...item.data, [column.key]: !value } })}
              >
                {value ? 'Yes' : 'No'}
              </button>
            ) : (
              <input
                className="input"
                type={column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : 'text'}
                defaultValue={value === undefined || value === null ? '' : String(value)}
                onBlur={(event) =>
                  store.patchItem(item.id, {
                    data: { ...item.data, [column.key]: event.target.value },
                  })
                }
              />
            )}
          </label>
        )
      })}

      <div className="section">
        <h3 className="section-title">Attached files</h3>
        {attachments.length === 0 ? (
          <p className="quiet">Nothing attached.</p>
        ) : (
          <ul className="file-list">
            {attachments.map((file) => (
              <li key={file.id} className="file-row">
                <button className="file-main" onClick={() => void store.openFile(file)}>
                  <span className="file-name">{file.name}</span>
                  <span className="file-meta">
                    {bytes(file.size)} · {timeAgo(file.created_at)}
                  </span>
                </button>
                <button className="btn btn-quiet btn-small" onClick={() => void store.removeFile(file)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="btn btn-small btn-block">
          {store.busy ? 'Uploading…' : 'Attach a file'}
          <input
            type="file"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void store.upload(file, item.id)
              event.target.value = ''
            }}
          />
        </label>
      </div>

      <div className="item-sheet-foot">
        <div className="item-meta">
          {author?.display_name ?? 'Someone'} · edited {timeAgo(item.updated_at)}
        </div>
        <div className="item-actions">
          <button className="btn btn-quiet btn-small" onClick={() => store.moveItem(item.id, -1)}>
            Move up
          </button>
          <button className="btn btn-quiet btn-small" onClick={() => store.moveItem(item.id, 1)}>
            Move down
          </button>
          <button
            className="btn btn-danger btn-small"
            onClick={() => {
              store.deleteItem(item.id)
              onClose()
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </Sheet>
  )
}
