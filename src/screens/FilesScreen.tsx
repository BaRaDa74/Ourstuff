import { useMemo } from 'react'
import { Empty } from '../components/ui'
import { bytes, timeAgo } from '../lib/format'
import { useStore } from '../state/store'

export function FilesScreen() {
  const store = useStore()
  const files = useMemo(
    () => store.files.filter((file) => !file.deleted_at && !file.item_id),
    [store.files],
  )

  return (
    <div className="screen">
      <p className="screen-lede">
        Anything you put here is available to everyone in the space. Files attached to a single item
        live in that item instead.
      </p>

      {files.length === 0 ? (
        <Empty icon="↥" title="Nothing shared yet" hint="Photos, PDFs, a document someone needs." />
      ) : (
        <ul className="file-list">
          {files.map((file) => (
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

      <label className="btn btn-primary btn-block">
        {store.busy ? 'Uploading…' : 'Upload a file'}
        <input
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void store.upload(file, null)
            event.target.value = ''
          }}
        />
      </label>
    </div>
  )
}
