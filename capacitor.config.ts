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
    // The calendar drawing in res/drawable, for reminders in the status bar.
    LocalNotifications: { smallIcon: 'ic_notification', iconColor: '#1F7A4D' },
  },
}

export default config
