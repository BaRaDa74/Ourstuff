import { useEffect, useMemo, useRef, useState } from 'react'
import { Empty } from '../components/ui'
import { timeAgo } from '../lib/format'
import { sortByPosition } from '../lib/position'
import { useStore } from '../state/store'
import type { Note } from '../lib/types'

export function NotesScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const store = useStore()
  const notes = useMemo(
    () => sortByPosition(store.notes.filter((note) => !note.deleted_at)),
    [store.notes],
  )

  return (
    <div className="screen">
      {notes.length === 0 ? (
        <Empty icon="✎" title="No notes yet" hint="Addresses, codes, the thing nobody remembers." />
      ) : (
        <ul className="list-plain">
          {notes.map((note) => (
            <li key={note.id}>
              <button className="row-card" onClick={() => onOpen(note.id)}>
                <span className="row-card-title">{note.title}</span>
                <span className="row-card-meta">
                  {note.body.replace(/\s+/g, ' ').slice(0, 80) || 'Empty note'} · {timeAgo(note.updated_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        className="btn btn-primary btn-block"
        onClick={() => {
          const id = store.addNote()
          if (id) onOpen(id)
        }}
      >
        New note
      </button>
    </div>
  )
}

export function NoteEditor({ note, onBack }: { note: Note; onBack: () => void }) {
  const store = useStore()
  const [title, setTitle] = useState(note.title)
  const [body, setBody] = useState(note.body)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    setTitle(note.title)
    setBody(note.body)
  }, [note.id])

  function schedule(patch: { title?: string; body?: string }) {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => store.patchNote(note.id, patch), 600)
  }

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
    },
    [],
  )

  return (
    <div className="screen screen-note">
      <input
        className="input input-title input-bare"
        value={title}
        placeholder="Title"
        onChange={(event) => {
          setTitle(event.target.value)
          schedule({ title: event.target.value })
        }}
      />
      <textarea
        className="textarea"
        value={body}
        placeholder="Write anything…"
        onChange={(event) => {
          setBody(event.target.value)
          schedule({ body: event.target.value })
        }}
      />
      <div className="note-foot">
        <span className="quiet">Edited {timeAgo(note.updated_at)}</span>
        <button
          className="btn btn-danger btn-small"
          onClick={() => {
            store.deleteNote(note.id)
            onBack()
          }}
        >
          Delete note
        </button>
      </div>
    </div>
  )
}
