import { useCallback, useEffect, useState } from 'react'

// "Install" for a web app means the home-screen install the browser offers, which
// only happens from the served site: a downloaded .html file cannot be installed.
// Chrome fires `beforeinstallprompt` when the app qualifies; the event has to be
// held onto, because it arrives long before anyone taps a button.

type PromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: PromptEvent | null = null
const subscribers = new Set<() => void>()

function announce() {
  subscribers.forEach((notify) => notify())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as PromptEvent
    announce()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    announce()
  })
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * Browsers are not obliged to fire the install prompt, and iPhone never does, so
 * there is always a fallback sentence naming the menu item that installs the app.
 */
export function installHint(): string | null {
  if (typeof navigator === 'undefined' || isStandalone()) return null
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return 'To keep it: tap Share, then Add to Home Screen.'
  return 'To keep it: open the browser menu and choose Install app, or Add to Home screen.'
}

export function useInstall() {
  const [canPrompt, setCanPrompt] = useState(Boolean(deferred))
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const sync = () => setCanPrompt(Boolean(deferred))
    subscribers.add(sync)
    sync()
    return () => {
      subscribers.delete(sync)
    }
  }, [])

  const install = useCallback(async () => {
    const event = deferred
    if (!event) return
    await event.prompt()
    const choice = await event.userChoice
    deferred = null
    setCanPrompt(false)
    if (choice.outcome === 'accepted') setInstalled(true)
  }, [])

  return {
    canPrompt,
    installed,
    install,
    hint: canPrompt || installed ? null : installHint(),
  }
}
