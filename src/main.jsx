import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { createAuthComposition } from './composition/createAuthComposition.js'
import { AuthProvider } from './context/AuthProvider.jsx'
import { createAnalyticsComposition } from './composition/createAnalyticsComposition.js'

const authComposition = createAuthComposition()
const analytics = createAnalyticsComposition()
analytics.start()
if (import.meta.hot) import.meta.hot.dispose(() => analytics.stop())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider {...authComposition}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
)
