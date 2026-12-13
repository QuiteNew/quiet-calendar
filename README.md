# Quiet Calendar

A private calendar web app for reminders with notifications and time blocks.
It does not sync with Google or any other calendar service.

Everything is stored in your browser (localStorage). Reminders notify you while
the app is open in a tab. Allow notifications to get a system alert. Without
them, due reminders show as a banner at the top of the page.

## Development

Requires Node.js 20 or newer.

```sh
npm install
npm run dev           # start the dev server
npm run build         # type-check and build to dist/
npm run lint          # ESLint
npm run format        # Prettier (write)
npm run format:check  # Prettier (check only)
```

Built with Vite, React and TypeScript.
