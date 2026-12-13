# CLAUDE.md

Quiet Calendar: a private calendar web app (reminders with notifications, and
time blocks). No Google or other calendar sync. Vite + React + TypeScript,
linted with ESLint and formatted with Prettier.

## Rules

- Work only inside this repo folder. Do not touch anything else in the user's
  git or GitHub account.
- Never add a "Co-authored-by" line or any Claude attribution to commit
  messages, PR titles or PR descriptions.
- Commit with the user's own local git name and email; never change git config.
- Work in small, separate commits.
- Write commit messages, PR titles and PR descriptions in plain, human wording
  and in past tense: "Added week view", not "Add week view".

## Commands

- `npm run dev` / `npm run build`
- `npm run lint` / `npm run format:check`

TypeScript is pinned to 6.0.x because typescript-eslint does not yet support
TypeScript 7.
