import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initConsent } from './components/CookieBanner'
import './styles.css'
import './styles/ui.css'
import './styles/shell.css'
import './styles/dock.css'
import './styles/left.css'
import './styles/right.css'
import './styles/canvas.css'
import './styles/dialogs.css'
import './styles/pages.css'
import './styles/mobile.css'

initConsent()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
