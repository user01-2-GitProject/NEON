import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { recordPageLoad } from './telemetry.ts'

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
