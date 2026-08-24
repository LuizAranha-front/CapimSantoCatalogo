import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { createAuthComposition } from './composition/createAuthComposition.js'
import { AuthProvider } from './context/AuthProvider.jsx'

const authComposition = createAuthComposition()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider {...authComposition}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
)
