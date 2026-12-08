import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(<App />)
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // updateViaCache: 'none' keeps the worker itself out of the HTTP cache, so a
    // deploy reaches an installed app on the next load instead of an hour later.
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // offline support is a bonus; the app still works without it
    })
  })
}
