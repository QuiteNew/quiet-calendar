# Roadmap

Quiet Calendar is a private calendar for reminders and time blocks, with
notifications. It syncs between your own devices through a small server you run
yourself, and never with Google or any other calendar service. This file holds
the plan, the decisions behind it and the conventions for working on it.

## Done

- [x] Week view with time blocks and reminders
- [x] Browser notifications and a banner for due reminders
- [x] Custom reminders: description, repeat days, send again
- [x] Alerts for time blocks
- [x] Week view fixes: overlapping blocks side by side, opens at the current
      time
- [x] Editing entries and a list view with search
- [x] Sync server with SQLite, and syncing in the web app
- [x] The sync server also serves the web app
- [x] Android app with Capacitor: syncs with the server and schedules
      notifications that arrive while the app is closed

## Next

1. [ ] **Phone layout**: the screens are still laid out for a computer. On a
       phone the week columns are very narrow and the sync panel runs off the
       left edge.
2. [ ] **Notifications while the web app is closed**: web push from the server.

## Open decisions

Where the server runs is still open: a cheap VPS, Fly.io, Render or a home PC
all work, since the server needs nothing but Node.js 24.

## Decisions

Syncing goes through our own small Node server with SQLite, with no Google,
Firebase, Supabase or other third-party services. The phone version is a native
Android app only, not iOS, built with Capacitor so it shares all of its code
with the web app. Everything should stay simple and easy to organize.

## Conventions

Work happens in small, separate commits. A commit message has a short title in
past tense, such as "Added week view", followed by a description written as a
plain paragraph. Commits are made with the author's own git name and email, and
carry no co-author or tool attribution lines.

TypeScript is pinned to 6.0.x because typescript-eslint does not support
TypeScript 7 yet.
