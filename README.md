# Quiet Calendar

A private calendar for reminders and time blocks, with notifications. It does
not sync with Google or any other calendar service. Instead it syncs between
your own devices through a small server that you run yourself.

## Features

Reminders have a title, an optional description that is shown in the
notification, and a time. They can repeat weekly on chosen days and can be sent
again every few minutes, a set number of times. Time blocks reserve a stretch of
time and can alert you a chosen number of minutes before they start.

The week view shows Monday to Sunday by hour. It opens at the current time,
marks the current time with a line, and places overlapping time blocks side by
side. The list view shows every entry in one place, with repeating reminders
first, then upcoming entries by day and past ones folded away, and a search box
for titles and descriptions. Clicking an entry in either view opens it for
editing.

Notifications appear as system notifications once you allow them, and as a
banner at the top of the page either way. They only work while the app is open
in a tab. Alerts missed while it was closed show when you open it again, unless
they are more than a day old.

Entries are saved in the browser. When sync is turned on, every change is also
sent to your server and the other devices pick it up within half a minute. If
the same entry was edited on two devices, the newer edit wins.

## Running the sync server

The server needs Node.js 24 or newer and has no other dependencies. It keeps
its data in a SQLite file and also serves the web app, so one address is all
you need.

```sh
npm install
cp .env.example .env     # then set QC_TOKEN to a long random secret
npm run build            # builds the web app into dist/
npm run server           # starts the server on http://localhost:8787
```

Open the address in a browser, click **Sync off** in the toolbar and enter the
token from `.env`. Do the same on every device you want to keep in step. The
token is the only password, so keep it long and private, and put the server
behind HTTPS when it is reachable from the internet.

The settings in `.env` are `QC_TOKEN` (required, at least 16 characters),
`PORT` (default 8787), `QC_DB` (default `data/quiet-calendar.db`) and
`QC_WEB_ROOT` (default `dist`). To back up your calendar, copy the database
file.

## Roadmap

Done:

- [x] Week view with time blocks and reminders
- [x] Browser notifications and a banner for due reminders
- [x] Custom reminders: description, repeat days, send again
- [x] Alerts for time blocks
- [x] Week view fixes: overlapping blocks side by side, opens at the current
      time
- [x] Editing entries and a list view with search
- [x] Sync server with SQLite, and syncing in the web app

Next:

1. [ ] **Android app**: a native Android app (no iOS) that syncs with the
       server and schedules notifications on the phone, so they arrive while
       the app is closed.
2. [ ] **Notifications while the web app is closed**: web push from the server.

Open decisions:

- Where the server runs (a cheap VPS, Fly.io, Render or a home PC).
- What the Android app is built with (Kotlin, or React Native / Capacitor to
  share code with the web app).

## Project structure

```
quiet-calendar/
├── index.html                  # page shell
├── public/                     # static files (favicon)
├── src/                        # the web app
│   ├── main.tsx                # React entry point
│   ├── App.tsx                 # toolbar, views, form, banner, sync
│   ├── index.css               # all styles
│   ├── calendar/
│   │   ├── types.ts            # Reminder, TimeBlock and stored data
│   │   ├── storage.ts          # load and save to localStorage
│   │   ├── useCalendarData.ts  # React state, tracks unsynced changes
│   │   ├── dates.ts            # date helpers (week start, formatting)
│   │   ├── recurrence.ts       # when repeating reminders go off
│   │   ├── EntryForm.tsx       # form to add and edit entries
│   │   ├── WeekView.tsx        # the week grid
│   │   └── ListView.tsx        # every entry in a searchable list
│   ├── notifications/
│   │   ├── schedule.ts         # which alerts are due in a time window
│   │   ├── useReminderNotifications.ts  # checks every 10 s, shows alerts
│   │   ├── NotificationToggle.tsx       # asks for notification permission
│   │   └── DueBanner.tsx       # in-page list of alerts that went off
│   └── sync/
│       ├── merge.ts            # what to send, how to apply what comes back
│       ├── api.ts              # talks to the server, stores the token
│       ├── useSync.ts          # when to sync and the sync status
│       └── SyncPanel.tsx       # the sync button and its settings
├── server/                     # the sync server
│   ├── main.ts                 # HTTP server, token check, routes
│   ├── store.ts                # SQLite storage, newer edit wins
│   ├── validate.ts             # checks sync requests
│   ├── static.ts               # serves the built web app
│   └── *.test.ts               # tests (npm test)
├── .env.example                # server settings to copy into .env
├── eslint.config.js
├── .prettierrc.json
├── vite.config.ts
└── tsconfig*.json
```

## Development

Requires Node.js 24 or newer.

```sh
npm install
npm run dev           # web app dev server, forwards /api to the sync server
npm run server        # sync server (needs a .env with QC_TOKEN)
npm run build         # type-check and build to dist/
npm test              # server tests
npm run lint          # ESLint
npm run format        # Prettier (write)
npm run format:check  # Prettier (check only)
```

Built with Vite, React and TypeScript.
