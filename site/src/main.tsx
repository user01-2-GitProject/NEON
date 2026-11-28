import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { recordJsError, recordPageLoad } from './telemetry.ts'

/* Uncaught errors and rejected promises are otherwise silent: no
   error boundary exists, so a broken page leaves no signal at all.
   Registered before the first render so a throw during mount is
   caught too. Resource errors (img/script/link) target the element,
   not the window — image failures already have image_error — so only
   script exceptions (target === window) are recorded here. */
window.addEventListener('error', (e) => {
  if (e.target !== window || !e.message) return
  recordJsError('error', e.message)
})
window.addEventListener('unhandledrejection', (e) => {
  recordJsError('rejection', e.reason instanceof Error ? e.reason.message : String(e.reason))
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/* Page-load timing (telemetry.ts): the load event may already have
   fired if this module evaluates late — record at once then, instead
   of waiting for an event that never comes. */
if (document.readyState === 'complete') {
  recordPageLoad()
} else {
  window.addEventListener('load', recordPageLoad, { once: true })
}
