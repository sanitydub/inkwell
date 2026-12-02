# Development

[← Back to the README](../README.md)

## Getting started

You need Node.js 22.13 or newer (Inkwell uses its built-in SQLite).

```bash
npm install
npm run dev          # http://localhost:5173
npm run check        # type-check
npm test             # build, then run the automated tests
npm run screenshots  # regenerate docs/screenshots
npm run icons        # regenerate static/icons from static/favicon.svg
```

**Tests.** `npm test` builds the app, starts it with a throwaway database, and checks the main features through the API: accounts and sign-in limits, admin tools, saving, search, tags, notebooks, trash, links, version history, API tokens, attachments, import and export, backups, the Today note, phone install and quick capture. Small tests for the text helpers (tags, links, fuzzy matching, diffs) run alongside. Tests live in `tests/`; add one when you add or fix a feature.

**Screenshots.** `npm run screenshots` runs the app with demo notes and captures the images in `docs/screenshots` with a Chromium-based browser (Brave, Chrome, Chromium or Edge; set `BROWSER_PATH` to choose one). Run it after visible changes and commit the new images.

**Icons.** `npm run icons` draws the app and shortcut icons in `static/icons` from `static/favicon.svg`. Run it after changing the logo.

## How it's built

[SvelteKit](https://svelte.dev/docs/kit) 3 (Svelte 5), Node's built-in `node:sqlite` with full-text search (FTS5), CodeMirror 6 for the editor, and marked with DOMPurify for rendering.

```
src/
  env.ts                  settings from environment variables (checked at startup)
  hooks.server.ts         finds the signed-in user; starts the backup schedule
  lib/server/             database, migrations, accounts, notes, backups (server only)
  lib/workspace.svelte.ts the app's state: note list, open note, autosave
  lib/components/         sidebar, note list, editor, history, command palette
  routes/api/             the JSON API (see api.md)
  routes/settings/        the Settings page
  service-worker/         keeps the app's files on installed phones
static/                   icons and the install manifest
tests/
  api/                    feature tests, run against the built app
  unit/                   tests for small helpers
```

**Database changes.** Migrations are the `migrations` array in `src/lib/server/db.ts`, tracked with SQLite's `user_version`. Add a new entry for each change, and never edit one that has shipped.

## Checks on GitHub

Every pull request runs the type-check and tests on Node 22 and 24, and checks that the Docker image builds and starts ([Tests workflow](../.github/workflows/test.yml)).

## Releasing

Releases are made on GitHub; nothing needs to be run locally.

1. Go to **Releases → Draft a new release**.
2. Under **Choose a tag**, type the new version with a `v` in front, e.g. `v1.2.0`, and pick **Create new tag on publish**. Use the next major number (`v2.0.0`) when upgrading needs people to do something, the next minor (`v1.3.0`) for new features, and the next patch (`v1.2.1`) for fixes only.
3. Click **Generate release notes**, tidy them up if you like, and click **Publish release**.

The [Release workflow](../.github/workflows/release.yml) then runs the tests and publishes the image to `ghcr.io/sanitydub/inkwell`, for amd64 and arm64, with the tags `1.2.0`, `1.2`, `1` and `latest`. It takes about ten minutes; progress shows under **Actions**.
