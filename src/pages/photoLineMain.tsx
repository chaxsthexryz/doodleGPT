import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { PhotoLineStudio } from '../components/PhotoLineStudio'
import { ToastStack } from '../components/ui/Toast'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/shell.css'
import '../styles/right.css'
import '../styles/pages.css'
import '../styles/tools.css'
import '../styles/mobile.css'
import '../styles/photoLine.css'

initConsent()

const rootEl = document.getElementById('photo-line-root')
if (rootEl) {
  createRoot(rootEl).render(
    <>
      <PhotoLineStudio />
      <ToastStack />
    </>
  )
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
