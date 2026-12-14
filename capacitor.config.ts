import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.quietcalendar',
  appName: 'Quiet Calendar',
  webDir: 'dist',
  plugins: {
    // Sends the app's requests through Android's own networking instead of
    // the WebView. Without it, the WebView holds back requests to a server on
    // the local network, waiting for a permission prompt nobody can answer.
    CapacitorHttp: { enabled: true },
  },
}

export default config
