import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { CursiveCopyBox } from '../components/CursiveCopyBox'
import { CursiveStudio } from '../components/CursiveStudio'
import { ToastStack } from '../components/ui/Toast'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/shell.css'
import '../styles/right.css'
import '../styles/canvas.css'
import '../styles/pages.css'
import '../styles/tools.css'
import '../styles/cursiveCopy.css'
import '../styles/mobile.css'

initConsent()

const rootEl = document.getElementById('cursive-root')
if (rootEl) {
  createRoot(rootEl).render(
    <>
      <CursiveStudio />
      <ToastStack />
    </>
  )
}

const copyRootEl = document.getElementById('cursive-copy-root')
if (copyRootEl) {
  createRoot(copyRootEl).render(<CursiveCopyBox />)
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
