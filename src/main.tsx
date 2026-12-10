import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { registerPwa } from './pwa/register'
import '@radix-ui/themes/tokens.css'
import '@radix-ui/themes/components.css'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('No se encontró el contenedor de la aplicación')

const pwaRegistration = registerPwa()
createRoot(root).render(<StrictMode><App pwaRegistration={pwaRegistration} /></StrictMode>)
