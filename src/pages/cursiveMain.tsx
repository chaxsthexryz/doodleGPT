import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../App'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import '../styles.css'
import '../styles/ui.css'
import '../styles/shell.css'
import '../styles/right.css'
import '../styles/canvas.css'
import '../styles/dialogs.css'
import '../styles/pages.css'
import '../styles/mobile.css'

initConsent()

const rootEl = document.getElementById('cursive-root')
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App preset="cursive" />
    </StrictMode>
  )
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
