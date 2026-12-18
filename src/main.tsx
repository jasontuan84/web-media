import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
// Catches the install prompt even if it fires before React mounts.
import './pwa/install'
// Follows the system colour scheme when the theme is set to System.
import './hooks/useTheme'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
