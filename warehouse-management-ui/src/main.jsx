import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { wakeApi } from './api.js'
import App from './App.jsx'
import './index.css'

wakeApi() // starts a sleeping hosted API while the user types; never awaited

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
