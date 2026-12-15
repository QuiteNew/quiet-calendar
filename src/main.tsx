import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { restoreNativeCopies } from './nativeCopy.ts'

// The app reads its data as it starts, so anything lost is put back first.
restoreNativeCopies()
  .catch((error) => console.warn("Couldn't restore saved data:", error))
  .finally(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  )
