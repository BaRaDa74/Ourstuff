import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { sortByPosition } from '../lib/position'
import type { Item, List } from '../lib/types'

type Filter = 'all' | 'open' | 'done'
type Drag = { id: string; from: number; to: number; startY: number; dy: number }

export function ListScreen({ list, onOpenItem }: { list: List; onOpenItem: (id: string) => void }) {
  const store = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [draft, setDraft] = useState('')
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const rowsRef = useRef(new Map<string, HTMLLIElement>())

  const items = useMemo(
    () => sortByPosition(store.items.filter((item) => item.list_id === list.id && !item.deleted_at)),
    [store.items, list.id],
  )

  const visible = useMemo(() => {
    if (filter === 'open') return items.filter((item) => !item.done)
    if (filter === 'done') return items.filter((item) => item.done)
    return items
  }, [items, filter])

  const canDrag = filter === 'all' && items.length > 1

  useEffect(() => {
    if (!drag) return

    const first = items[0] ? rowsRef.current.get(items[0].id) : null
    const rowHeight = Math.max(first?.offsetHeight ?? 56, 40)

    const onMove = (event: PointerEvent) => {
      const current = dragRef.current
      if (!current) return
      const dy = event.clientY - current.startY
      const shift = Math.round(dy / rowHeight)
      const next: Drag = {
        ...current,
        dy,
        to: Math.min(Math.max(current.from + shift, 0), items.length - 1),
      }
      dragRef.current = next
      setDrag(next)
    }

    const finish = () => {
      const current = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (!current) return
      const delta = current.to - current.from
      const direction = delta > 0 ? 1 : -1
      for (let step = 0; step < Math.abs(delta); step += 1) {
        store.moveItem(current.id, direction)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
  }, [drag, items, store])

  function beginDrag(event: React.PointerEvent, id: string, index: number) {
    if (!canDrag) return
    event.preventDefault()
    const next: Drag = { id, from: index, to: index, startY: event.clientY, dy: 0 }
    dragRef.current = next
    setDrag(next)
  }

  const openCount = items.filter((item) => !item.done).length

  return (
    <div className="screen screen-list">
      <div className="segmented segmented-small" role="tablist">
        {(['all', 'open', 'done'] as Filter[]).map((option) => (
          <button
            key={option}
            role="tab"
            aria-selected={filter === option}
            className={filter === option ? 'active' : ''}
            onClick={() => setFilter(option)}
          >
            {option === 'all'
              ? `All ${items.length}`
              : option === 'open'
                ? `Open ${openCount}`
                : `Done ${items.length - openCount}`}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="quiet">
          {filter === 'done'
            ? 'Nothing ticked off yet.'
            : filter === 'open'
              ? 'Everything is done.'
              : 'Nothing here yet — add the first thing below.'}
        </p>
      ) : (
        <ul className="item-list">
          {visible.map((item, index) => (
            <ItemRow
              key={item.id}
              item={item}
              columnKey={list.columns[0]?.key}
              dragging={drag?.id === item.id}
              offset={drag?.id === item.id ? drag.dy : 0}
              dropTarget={Boolean(drag && drag.id !== item.id && drag.to === index)}
              canDrag={canDrag}
              register={(element) => {
                if (element) rowsRef.current.set(item.id, element)
                else rowsRef.current.delete(item.id)
              }}
              onOpen={() => onOpenItem(item.id)}
              onToggle={() => store.toggleItem(item.id)}
              onDragStart={(event) => beginDrag(event, item.id, index)}
            />
          ))}
        </ul>
      )}

      <form
        className="quick-add"
        onSubmit={(event) => {
          event.preventDefault()
          if (!draft.trim()) return
          store.addItem(list.id, draft)
          setDraft('')
        }}
      >
        <input
          className="input"
          value={draft}
          placeholder="Add an item"
          enterKeyHint="done"
          onChange={(event) => setDraft(event.target.value)}
        />
        <button className="btn btn-primary btn-icon" type="submit" aria-label="Add item" disabled={!draft.trim()}>
          +
        </button>
      </form>
    </div>
  )
}

function ItemRow({
  item,
  columnKey,
  dragging,
  offset,
  dropTarget,
  canDrag,
  register,
  onOpen,
  onToggle,
  onDragStart,
}: {
  item: Item
  columnKey?: string
  dragging: boolean
  offset: number
  dropTarget: boolean
  canDrag: boolean
  register: (element: HTMLLIElement | null) => void
  onOpen: () => void
  onToggle: () => void
  onDragStart: (event: React.PointerEvent) => void
}) {
  const extra = columnKey ? String(item.data[columnKey] ?? '') : ''

  return (
    <li
      ref={register}
      className={`item-row${item.done ? ' item-done' : ''}${dragging ? ' item-dragging' : ''}${dropTarget ? ' item-drop' : ''}`}
      style={dragging ? { transform: `translateY(${offset}px)`, zIndex: 5 } : undefined}
    >
      <button
        className={`check${item.done ? ' check-on' : ''}`}
        onClick={onToggle}
        aria-label={item.done ? `Mark ${item.title} as not done` : `Mark ${item.title} as done`}
        aria-pressed={item.done}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M4 10.5l4 4 8-9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <button className="item-main" onClick={onOpen}>
        <span className="item-title">{item.title}</span>
        {extra ? <span className="item-extra">{extra}</span> : null}
      </button>

      {canDrag ? (
        <button className="grip" aria-label="Reorder" onPointerDown={onDragStart}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8" cy="5" r="1.4" />
            <circle cx="12" cy="5" r="1.4" />
            <circle cx="8" cy="10" r="1.4" />
            <circle cx="12" cy="10" r="1.4" />
            <circle cx="8" cy="15" r="1.4" />
            <circle cx="12" cy="15" r="1.4" />
          </svg>
        </button>
      ) : null}
    </li>
  )
}
