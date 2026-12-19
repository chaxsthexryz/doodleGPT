import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { ToastStack } from '../components/ui/Toast'
import { WetInkStudio } from '../components/WetInkStudio'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/shell.css'
import '../styles/right.css'
import '../styles/pages.css'
import '../styles/tools.css'
import '../styles/mobile.css'

initConsent()

const rootEl = document.getElementById('signature-root')
if (rootEl) {
  createRoot(rootEl).render(
    <>
      <WetInkStudio preset="signature" />
      <ToastStack />
    </>
  )
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
