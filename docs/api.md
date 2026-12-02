# API

[← Back to the README](../README.md)

Everything the app does goes through a JSON API, so scripts and other apps can read and write your notes too.

## Signing in with a token

Create a token in **Settings → API tokens**. Give it a name, choose **Read & write** or **Read only**, and pick when it expires (30 days, 90 days, a year, or never). It's shown once: Inkwell keeps only a hash of it.

Send it in the `Authorization` header:

```bash
# List your notes
curl -H "Authorization: Bearer ink_…" http://localhost:3000/api/notes

# Create a note
curl -H "Authorization: Bearer ink_…" -H "content-type: application/json" \
  -d '{"title":"From a script","content":"Hello #api"}' http://localhost:3000/api/notes
```

- A token can do anything you can, except the routes under `/api/me/password`, `/api/me/sessions`, `/api/me/tokens` and `/api/admin`. Those need you signed in on the website.
- Read-only tokens get `403` for anything but `GET`.
- Revoking a token, or deleting the account, stops it at once. Changing your password doesn't.

The website itself signs in with a session cookie, from `/api/auth/login` or `/api/auth/register`. Requests that change data with a cookie must come from the app's own address (the `Origin` header). Token requests don't need that.

## Endpoints

Bodies and responses are JSON unless noted.

### Account

| Method | Path | Body, query or result |
| --- | --- | --- |
| `POST` | `/api/auth/register` | `{ username, password }` |
| `POST` | `/api/auth/login` | `{ username, password }` |
| `POST` | `/api/auth/logout` | |
| `GET` | `/api/me` | the signed-in account |
| `POST` | `/api/me/password` | `{ currentPassword, newPassword }`; signs out your other devices |
| `GET` | `/api/me/sessions` | how many other devices are signed in |
| `DELETE` | `/api/me/sessions` | signs out your other devices |
| `GET` | `/api/me/preferences` | `{ noteSort: { by, order } }` |
| `PATCH` | `/api/me/preferences` | `{ noteSort: { by: "updated" \| "created" \| "title", order: "asc" \| "desc" } }`; the list order on every device |
| `GET` | `/api/me/tokens` | your API tokens (never their secrets) |
| `POST` | `/api/me/tokens` | `{ name, scope: "read" \| "write", expiresInDays: 30 \| 90 \| 365 \| null }`; returns `{ token, secret }`, the only time the secret is shown |
| `DELETE` | `/api/me/tokens/:id` | revokes a token |

### Notes

| Method | Path | Body, query or result |
| --- | --- | --- |
| `GET` | `/api/notes` | `?view=all\|pinned\|trash&q=…&notebook=<id>&tag=<name>&sort=updated\|created\|title&order=asc\|desc`. Without `sort`, your saved order. Pinned notes come first in `all`; searches are ordered by best match, and the trash by when notes were trashed. |
| `POST` | `/api/notes` | `{ title?, content?, notebookId? }` |
| `GET` | `/api/notes/:id` | |
| `PATCH` | `/api/notes/:id` | any of `{ title, content, notebookId, pinned, trashed }` |
| `DELETE` | `/api/notes/:id` | deletes for good |
| `DELETE` | `/api/trash` | empties the trash |
| `POST` | `/api/today` | `{ date: "2026-12-02" }`: the note titled with that date (outside the trash), created in the "Daily notes" notebook if there isn't one. Returns `{ note, created }`. |
| `GET` | `/api/titles` | every note title (for resolving links) |
| `GET` | `/api/notes/:id/backlinks` | notes that `[[link]]` here, with the linking line |
| `GET` | `/api/notes/:id/relink` | `?from=<old title>`: notes whose links would move to this note's current title |
| `POST` | `/api/notes/:id/relink` | `{ from }`: rewrites those links to the current title |
| `GET` | `/api/notes/:id/versions` | earlier versions, newest first, without their text |
| `GET` | `/api/notes/:id/versions/:vid` | one version with its `title` and `content` |
| `POST` | `/api/notes/:id/versions/:vid/restore` | puts that version back, keeping the current text as a version first; returns the note |

### Notebooks and tags

| Method | Path | Body, query or result |
| --- | --- | --- |
| `GET` | `/api/notebooks` | notebooks with note counts |
| `POST` | `/api/notebooks` | `{ name }` |
| `PATCH` | `/api/notebooks/:id` | `{ name }` |
| `DELETE` | `/api/notebooks/:id` | its notes are kept, without a notebook |
| `GET` | `/api/tags` | tags in use, with note counts |

### Files, import and export

| Method | Path | Body, query or result |
| --- | --- | --- |
| `POST` | `/api/attachments` | form data with one or more `files`; returns each file's `url` and ready-to-insert `markdown` |
| `GET` | `/api/attachments` | your attachments, with the notes that link to each (`history: true` when only an earlier version does) |
| `GET` | `/api/attachments/:id/:name` | the file; images display, other files download |
| `DELETE` | `/api/attachments/:id` | deletes one attachment |
| `DELETE` | `/api/attachments?unused=true` | deletes attachments no note links to |
| `POST` | `/api/import` | form data with one or more `files` (`.md`, `.txt`, `.docx`, `.zip`) |
| `GET` | `/api/export` | a zip of all notes outside the trash, with attachments |

### Admins only

| Method | Path | Body, query or result |
| --- | --- | --- |
| `GET` | `/api/admin/users` | every account, with note counts |
| `POST` | `/api/admin/users` | `{ username, password, isAdmin? }` |
| `PATCH` | `/api/admin/users/:id` | `{ password?, isAdmin? }` |
| `DELETE` | `/api/admin/users/:id` | deletes the account and its notes |
| `GET` | `/api/admin/backups` | backup settings, and the backups kept |
| `POST` | `/api/admin/backups` | makes a backup now and returns it |
| `GET` | `/api/admin/backups/:name` | that backup as a zip |

### Server

| Method | Path | Body, query or result |
| --- | --- | --- |
| `GET` | `/api/health` | `{ ok: true, version }`, for uptime checks. Needs no sign-in. |

## Good to know

- **Tags** are read from `#words` in a note's text whenever it's saved (ignoring code), so there's nothing to write to. Filtering by `tag=project` also matches nested tags like `project/inkwell`.
- **Links** are `[[Title]]` or `[[Title|shown text]]` in a note's text, matched to note titles ignoring case.
- **Errors** look like `{ "status": 404, "message": "…" }`.
- **Too many requests** get status `429`, with a `Retry-After` header in seconds. See [sign-in limits](configuration.md#sign-in-limits).
