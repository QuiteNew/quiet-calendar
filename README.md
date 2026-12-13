# Quiet Calendar

A private calendar for reminders and time blocks, with notifications.
It does not sync with Google or any other calendar service.

## Features

- **Reminders**: a title, an optional description shown in the notification,
  and a time. They can repeat weekly on chosen days and be sent again every few
  minutes, a set number of times.
- **Time blocks**: reserved stretches of time, with an optional alert a chosen
  number of minutes before they start.
- **Week view**: Monday to Sunday by hour, with previous, today and next.
- **Notifications**: system notifications once you allow them, and a banner at
  the top of the page either way. They only work while the app is open in a
  tab. Alerts missed while it was closed show when you open it again, unless
  they are more than a day old.

Everything is stored in your browser (localStorage) for now.

## Roadmap

Done:

- [x] Week view with time blocks and reminders
- [x] Browser notifications and a banner for due reminders
- [x] Custom reminders: description, repeat days, send again
- [x] Alerts for time blocks

Next:

1. [ ] **Sync server**: a small Node server with SQLite in `server/` that stores
       reminders and time blocks. The web app syncs to it, so data is shared
       between devices. Self-hosted and private, with no third-party services.
2. [ ] **Android app**: a native Android app (no iOS) that syncs with the
       server and schedules notifications on the phone, so they arrive while
       the app is closed.
3. [ ] **Notifications while the web app is closed**: web push from the server.
4. [ ] **Manage entries**: a list of all reminders and blocks to edit, search
       and organize. Today you can only add and delete.
5. [ ] **Week view fixes**: show overlapping time blocks side by side, scroll
       to the current time on open.

Open decisions:

- Where the server runs (a cheap VPS, Fly.io, Render or a home PC).
- What the Android app is built with (Kotlin, or React Native / Capacitor to
  share code with the web app).
- How devices sign in to the server (one user, so a simple token may be enough).

## Project structure

```
quiet-calendar/
├── index.html                  # page shell
├── public/                     # static files (favicon)
├── src/
│   ├── main.tsx                # React entry point
│   ├── App.tsx                 # toolbar, banner, form and week view
│   ├── index.css               # all styles
│   ├── calendar/
│   │   ├── types.ts            # Reminder and TimeBlock
│   │   ├── storage.ts          # load and save to localStorage
│   │   ├── useCalendarData.ts  # React state for reminders and blocks
│   │   ├── dates.ts            # date helpers (week start, formatting)
│   │   ├── recurrence.ts       # when repeating reminders go off
│   │   ├── EntryForm.tsx       # form to add reminders and time blocks
│   │   └── WeekView.tsx        # the week grid
│   └── notifications/
│       ├── schedule.ts         # which alerts are due in a time window
│       ├── useReminderNotifications.ts  # checks every 10 s, shows alerts
│       ├── NotificationToggle.tsx       # asks for notification permission
│       └── DueBanner.tsx       # in-page list of alerts that went off
├── eslint.config.js
├── .prettierrc.json
├── vite.config.ts
└── tsconfig*.json
```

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
