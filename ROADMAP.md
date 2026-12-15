# Roadmap

Quiet Calendar is a private calendar for reminders and time blocks, with
notifications. It syncs between your own devices through a small server you run
yourself, and never with Google or any other calendar service. This file holds
the decisions behind it and the conventions for working on it.

## Progress

The checklist of what is done and what comes next is in the Roadmap section of
the [README](README.md#roadmap).

## Open decisions

The phone comes first: the Android app works fully on its own, and the next
step is to run the sync server inside the app, so the phone itself is the
server the other devices sync with. Where else the server could run (a cheap
VPS, Fly.io, Render or a home PC) is decided after that.

## Decisions

Syncing goes through our own small Node server with SQLite, with no Google,
Firebase, Supabase or other third-party services. The phone version is a native
Android app only, not iOS, built with Capacitor so it shares all of its code
with the web app. Notifications for the closed web app use standard web push,
which passes through the browser maker's push service; the messages are
encrypted end to end and the server needs no account or key from anyone.
Everything should stay simple and easy to organize.

## Conventions

Work happens in small, separate commits. A commit message has a short title in
past tense, such as "Added week view", followed by a description written as a
plain paragraph. Commits are made with the author's own git name and email, and
carry no co-author or tool attribution lines.

TypeScript is pinned to 6.0.x because typescript-eslint does not support
TypeScript 7 yet.
