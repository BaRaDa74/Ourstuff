import { useMemo, useState } from 'react'
import { Empty, Sheet } from '../components/ui'
import { timeAgo } from '../lib/format'
import { sortByPosition } from '../lib/position'
import { useStore } from '../state/store'
import type { ColumnDef } from '../lib/types'

const TEMPLATES: { id: string; name: string; hint: string; columns: ColumnDef[] }[] = [
  {
    id: 'shopping',
    name: 'Shopping',
    hint: 'Things to pick up, with quantities',
    columns: [{ key: 'qty', label: 'Qty', type: 'text' }],
  },
  {
    id: 'checklist',
    name: 'Checklist',
    hint: 'Jobs to tick off',
    columns: [],
  },
  {
    id: 'inventory',
    name: 'Inventory',
    hint: 'What you have and where it is',
    columns: [
      { key: 'where', label: 'Where', type: 'text' },
      { key: 'count', label: 'Count', type: 'number' },
    ],
  },
]

export function SpaceHome({
  onOpenList,
  onOpenNote,
}: {
  onOpenList: (id: string) => void
  onOpenNote: (id: string) => void
}) {
  const store = useStore()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [template, setTemplate] = useState(TEMPLATES[0]!.id)

  const lists = useMemo(() => sortByPosition(store.lists.filter((list) => !list.deleted_at)), [store.lists])
  const notes = useMemo(() => sortByPosition(store.notes.filter((note) => !note.deleted_at)), [store.notes])

  const openCount = store.items.filter((item) => !item.deleted_at && !item.done).length

  return (
    <div className="screen">
      <p className="screen-lede">
        {lists.length} {lists.length === 1 ? 'list' : 'lists'} · {openCount} open{' '}
        {openCount === 1 ? 'item' : 'items'} · {store.members.length}{' '}
        {store.members.length === 1 ? 'person' : 'people'}
      </p>

      {lists.length === 0 ? (
        <Empty
          icon="≡"
          title="No lists yet"
          hint="A shopping list is a good place to start."
          action={
            <button className="btn btn-primary" onClick={() => setAdding(true)}>
              New list
            </button>
          }
        />
      ) : (
        <ul className="list-plain">
          {lists.map((list) => {
            const items = store.items.filter((item) => item.list_id === list.id && !item.deleted_at)
            const done = items.filter((item) => item.done).length
            const progress = items.length === 0 ? 0 : Math.round((done / items.length) * 100)
            return (
              <li key={list.id}>
                <button className="list-card" onClick={() => onOpenList(list.id)}>
                  <span className="list-card-top">
                    <span className="list-card-name">{list.name}</span>
                    <span className="list-card-count">
                      {done}/{items.length}
                    </span>
                  </span>
                  <span className="progress" aria-hidden="true">
                    <span style={{ width: `${progress}%` }} />
                  </span>
                  <span className="list-card-meta">edited {timeAgo(list.updated_at)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {notes.length > 0 ? (
        <section className="section">
          <h2 className="section-title">Notes</h2>
          <ul className="list-plain">
            {notes.slice(0, 2).map((note) => (
              <li key={note.id}>
                <button className="row-card" onClick={() => onOpenNote(note.id)}>
                  <span className="row-card-title">{note.title}</span>
                  <span className="row-card-meta">{note.body.slice(0, 60) || 'Empty note'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <button className="btn btn-primary btn-block btn-new" onClick={() => setAdding(true)}>
        New list
      </button>

      <Sheet
        open={adding}
        title="New list"
        onClose={() => setAdding(false)}
        footer={
          <button
            className="btn btn-primary btn-block"
            onClick={() => {
              const chosen = TEMPLATES.find((entry) => entry.id === template) ?? TEMPLATES[0]!
              store.addList({ name: name || chosen.name, kind: chosen.id, columns: chosen.columns })
              setName('')
              setAdding(false)
            }}
          >
            Create list
          </button>
        }
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            autoFocus
            value={name}
            placeholder="Groceries"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="options">
          {TEMPLATES.map((entry) => (
            <button
              key={entry.id}
              className={`option${template === entry.id ? ' selected' : ''}`}
              onClick={() => setTemplate(entry.id)}
            >
              <span className="option-name">{entry.name}</span>
              <span className="option-hint">{entry.hint}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}
