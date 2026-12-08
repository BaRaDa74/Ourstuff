import { useEffect, useMemo, useState } from 'react'
import { APP_NAME } from './config'
import { Sheet, SyncChip } from './components/ui'
import { sortByPosition } from './lib/position'
import { Fatal, NeedsSchema, SpacePicker, Setup, Welcome } from './screens/Start'
import { SpaceHome } from './screens/SpaceHome'
import { ListScreen } from './screens/ListScreen'
import { ItemSheet } from './screens/ItemSheet'
import { NoteEditor, NotesScreen } from './screens/NotesScreen'
import { FilesScreen } from './screens/FilesScreen'
import { PeopleScreen } from './screens/PeopleScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StoreProvider, useStore } from './state/store'

type Tab = 'lists' | 'notes' | 'files' | 'people'

export default function App() {
  return (
    <StoreProvider>
      <Root />
    </StoreProvider>
  )
}

function Root() {
  const store = useStore()

  if (store.phase === 'boot') return <Splash />
  if (store.phase === 'setup') return <Setup />
  if (store.phase === 'sql') return <NeedsSchema />
  if (store.phase === 'error') return <Fatal message={store.message} />
  if (store.phase === 'welcome') return <Welcome />
  if (!store.space) return <SpacePicker />

  return <Workspace />
}

function Splash() {
  return (
    <div className="page page-centered">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">{APP_NAME}</span>
      </div>
      <p className="quiet">Opening your space…</p>
    </div>
  )
}

function Workspace() {
  const store = useStore()
  const [tab, setTab] = useState<Tab>('lists')
  const [listId, setListId] = useState<string | null>(null)
  const [noteId, setNoteId] = useState<string | null>(null)
  const [itemId, setItemId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const lists = useMemo(() => sortByPosition(store.lists.filter((list) => !list.deleted_at)), [store.lists])
  const list = lists.find((candidate) => candidate.id === listId) ?? null
  const note = store.notes.find((candidate) => candidate.id === noteId && !candidate.deleted_at) ?? null
  const item = store.items.find((candidate) => candidate.id === itemId && !candidate.deleted_at) ?? null
  const itemList = lists.find((candidate) => candidate.id === item?.list_id) ?? null

  useEffect(() => {
    if (listId && !list) setListId(null)
    if (noteId && !note) setNoteId(null)
    if (itemId && !item) setItemId(null)
  }, [item, itemId, list, listId, note, noteId])

  const editing = Boolean(list || note)
  const title = list ? list.name : note ? note.title : (store.space?.name ?? APP_NAME)

  function goBack() {
    if (list) setListId(null)
    if (note) setNoteId(null)
  }

  // Tapping a tab should leave an open list or note; otherwise the tab bar looks
  // live but the open detail screen keeps taking over the page.
  function selectTab(next: Tab) {
    setListId(null)
    setNoteId(null)
    setTab(next)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          {editing ? (
            <button className="icon-btn" onClick={goBack} aria-label="Back">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : null}
          <div className="topbar-titles">
            <p className="topbar-kicker">{editing ? (store.space?.name ?? '') : 'Shared space'}</p>
            <h1 className="topbar-title">{title}</h1>
          </div>
        </div>
        <div className="topbar-right">
          <SyncChip />
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path
                d="M10 3v1.6M10 15.4V17M3 10h1.6M15.4 10H17M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      {store.demo ? (
        <div className="demo-strip">
          <span>Demo data — nothing is saved.</span>
          <button className="link-btn" onClick={() => window.location.reload()}>
            Exit
          </button>
        </div>
      ) : null}

      <main className="app-main">
        {list ? (
          <ListScreen list={list} onOpenItem={setItemId} />
        ) : note ? (
          <NoteEditor note={note} onBack={goBack} />
        ) : tab === 'lists' ? (
          <SpaceHome onOpenList={setListId} onOpenNote={setNoteId} />
        ) : tab === 'notes' ? (
          <NotesScreen onOpen={setNoteId} />
        ) : tab === 'files' ? (
          <FilesScreen />
        ) : (
          <PeopleScreen />
        )}
      </main>

      <nav className="nav" aria-label="Sections">
        <TabButton id="lists" current={tab} onSelect={selectTab} label="Lists">
          <path d="M4 5.5h12M4 10h12M4 14.5h8" />
        </TabButton>
        <TabButton id="notes" current={tab} onSelect={selectTab} label="Notes">
          <path d="M5 3.5h10v13l-5-3-5 3z" />
        </TabButton>
        <TabButton id="files" current={tab} onSelect={selectTab} label="Files">
          <path d="M4 6.5h4l1.5 2H16v7H4z" />
        </TabButton>
        <TabButton id="people" current={tab} onSelect={selectTab} label="People">
          <circle cx="8" cy="7.5" r="2.6" />
          <path d="M3.5 16c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M13 6.2a2.4 2.4 0 0 1 0 4.6M14.5 16c0-1.8-.7-3-1.7-3.6" />
        </TabButton>
      </nav>

      <ItemSheet item={item} list={itemList} onClose={() => setItemId(null)} />

      <Sheet open={settingsOpen} title="Settings" onClose={() => setSettingsOpen(false)}>
        <SettingsScreen
          onSwitchSpace={() => {
            setSettingsOpen(false)
            store.closeSpace()
          }}
        />
      </Sheet>

      {store.notice ? (
        <button className="toast" onClick={store.dismissNotice} role="status">
          {store.notice}
        </button>
      ) : null}
    </div>
  )
}

function TabButton({
  id,
  current,
  onSelect,
  label,
  children,
}: {
  id: Tab
  current: Tab
  onSelect: (tab: Tab) => void
  label: string
  children: React.ReactNode
}) {
  const active = current === id
  return (
    <button
      className={`nav-item${active ? ' active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={() => onSelect(id)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
      <span>{label}</span>
    </button>
  )
}
