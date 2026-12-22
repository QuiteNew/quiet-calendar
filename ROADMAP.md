# Roadmap

Quiet Calendar is a private calendar for reminders and time blocks, with
notifications. It syncs between your own devices through a small server you run
yourself, and never with Google or any other calendar service. This file holds
the decisions behind it and the conventions for working on it.

## Progress

The checklist of what is done and what comes next is in the Roadmap section of
the [README](README.md#roadmap).

## Open decisions

The phone came first: the Android app works fully on its own and can be the
sync server for the other devices on the same network. Whether the Node server
should also run somewhere reachable from anywhere (a cheap VPS, Fly.io, Render
or a home PC), which would bring https and web push to the other devices, is
still open.

## Decisions

Syncing goes through our own small Node server with SQLite, with no Google,
Firebase, Supabase or other third-party services. The phone version is a native
Android app only, not iOS, built with Capacitor so it shares all of its code
with the web app. The server inside the Android app is written in Java on
Android's own SQLite and speaks the same API as the Node server, rather than
embedding Node in the app. Notifications for the closed web app use standard web push,
which passes through the browser maker's push service; the messages are
encrypted end to end and the server needs no account or key from anyone.
The desktop app is built with Electron, chosen over Tauri because it needs no
second language or toolchain.
Everything should stay simple and easy to organize.

## Conventions

Work happens in small, separate commits. A commit message has a short title in
past tense, such as "Added week view", followed by a description written as a
plain paragraph. Commits are made with the author's own git name and email, and
carry no co-author or tool attribution lines.

TypeScript is pinned to 6.0.x because typescript-eslint does not support
TypeScript 7 yet.
