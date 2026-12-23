import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { ToastStack } from '../components/ui/Toast'
import { WetInkStudio } from '../components/WetInkStudio'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/shell.css'
import '../styles/right.css'
import '../styles/canvas.css'
import '../styles/pages.css'
import '../styles/tools.css'
import '../styles/mobile.css'
import '../styles/dock.css'

initConsent()

const rootEl = document.getElementById('wet-ink-root')
if (rootEl) {
  createRoot(rootEl).render(
    <>
      <WetInkStudio />
      <ToastStack />
    </>
  )
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
