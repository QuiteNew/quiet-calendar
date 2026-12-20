import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { restoreNativeCopies } from './nativeCopy.ts'
import { keepForOffline } from './offline.ts'
import { applyTheme, followSystemTheme, savedTheme } from './theme.ts'
import { applyWeekStart, savedWeekStart } from './weekStart.ts'

keepForOffline()

// The app reads its data as it starts, so anything lost is put back first.
restoreNativeCopies()
  .catch((error) => console.warn("Couldn't restore saved data:", error))
  .finally(() => {
    // The saved theme may only now be back from the phone's own storage.
    applyTheme(savedTheme())
    applyWeekStart(savedWeekStart())
    followSystemTheme()
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
