import React from 'react'
import ReactDOM from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import App from '@/App.jsx'
import CloudflareHlsBridge from '@/components/CloudflareHlsBridge'
import '@/index.css'
import '@/styles/mobile-safe-area.css'
import '@/styles/fotoplay-workspace.css'
import '@/styles/fotoplay-desktop-compact.css'
import '@/styles/actor-workspace.css'
import '@/styles/set-workspace.css'
import '@/styles/set-designer-original-art.css'
import '@/styles/set-picker-embedded.css'
import '@/styles/compose-workspace.css'
import '@/styles/voice-recorder.css'
import '@/styles/studio-workspace-scroll.css'
import '@/styles/studio-selects.css'
import '@/styles/dossier-media-ratios.css'
import '@/styles/dossier-upload-icons.css'
import '@/styles/shoot-editor-timeline.css'
import { registerServiceWorker } from '@/lib/registerServiceWorker'
import { installIPadMediaGuard } from '@/lib/ipadMediaGuard'

import { propertyForHost } from '@/lib/digitalProperties'
const property = propertyForHost()
if (!property) {
  registerServiceWorker()
  installIPadMediaGuard()
} else {
  document.querySelectorAll('link[rel="manifest"],link[rel="icon"],link[rel="apple-touch-icon"]').forEach(el=>el.remove())
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <>
    <App />
    {!property && <CloudflareHlsBridge />}
    <Analytics />
  </>
)
