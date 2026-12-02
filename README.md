<p align="center">
  <img src="static/favicon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">Inkwell</h1>

<p align="center">
  A simple note-taking app you host yourself.<br>
  Write in a live view that formats as you type, find anything in an instant, and keep every note on your own server.
</p>

<p align="center">
  <a href="https://fernlightapps.com/inkwell/"><strong>Website</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="docs/guide.md">User guide</a> ·
  <a href="https://github.com/sanitydub/inkwell/releases">Releases</a>
</p>

<p align="center">
  <a href="https://github.com/sanitydub/inkwell/releases/latest"><img src="https://img.shields.io/github/v/release/sanitydub/inkwell?label=release" alt="Latest release"></a>
  <a href="https://github.com/sanitydub/inkwell/actions/workflows/test.yml"><img src="https://github.com/sanitydub/inkwell/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
</p>

![Inkwell on desktop: the note list, notebooks and tags in the sidebar, and a note open in the live view with its formatting toolbar](docs/screenshots/desktop-light.png)

| Dark theme, with a note’s backlinks open | On a phone |
| --- | --- |
| <img src="docs/screenshots/desktop-dark.png" alt="Inkwell in dark mode, showing a note with its Linked from list open"> | <img src="docs/screenshots/mobile-list.png" alt="The note list on a phone" width="150"> <img src="docs/screenshots/mobile-note.png" alt="A note open on a phone, in dark mode" width="150"> |

## What it does

- **Write** in one live view: Markdown formats as you type, with a toolbar for bold, highlights, headings, lists, checkboxes, links and tables. Paste or drop in images and files.
- **Capture** links, text and photos from your phone's Share menu or a browser button.
- **Organise** with notebooks, `#tags`, `[[links]]` between notes (with backlinks), pins, and a **Today** note for each day.
- **Find** anything with full-text search, or jump to a note by typing part of its title (Ctrl/⌘+P).
- **Keep it safe** with version history for every note, automatic daily backups of the whole server, and one-click export of everything.
- **Bring your notes** from Markdown files, Word documents, Obsidian or Joplin.
- **Share a server** with family or a team: everyone gets private notes, and admins manage accounts.
- **Use it anywhere**: phone and desktop layouts, light and dark themes, and it installs to your phone's home screen like an app.
- **Private by design**: no tracking and no outside requests. Your notes never leave your server.

## Install

You need a computer or server that's always on, with [Docker](https://docs.docker.com/get-docker/) installed. Inkwell runs on regular PCs and servers, and on boards like the Raspberry Pi.

1. Download the two setup files into a new folder:

   ```bash
   mkdir inkwell && cd inkwell
   curl -fsSLO https://raw.githubusercontent.com/sanitydub/inkwell/main/docker-compose.yml
   curl -fsSL -o .env https://raw.githubusercontent.com/sanitydub/inkwell/main/.env.docker.example
   ```

2. Open `.env` in a text editor and set `INKWELL_ORIGIN` to the address you'll type to reach Inkwell, such as `http://192.168.1.20:3000`.

3. Start it:

   ```bash
   docker compose up -d
   ```

4. Open that address and create your account. The first account becomes the admin.

Once everyone who needs an account has one, set `ALLOW_REGISTRATION=false` in `.env` and run `docker compose up -d` again. Admins can still add people from Settings.

To reach Inkwell from outside your home network, or to install it on a phone, serve it over HTTPS. [Setup and configuration](docs/configuration.md#https) shows how.

### Settings

All settings live in `.env`. The main ones:

| Setting | Default | What it does |
| --- | --- | --- |
| `INKWELL_ORIGIN` | `http://localhost:3000` | The exact address people use, including the port |
| `INKWELL_PORT` | `3000` | The port on your machine |
| `INKWELL_VERSION` | `latest` | Which release to run: `latest`, an exact one like `1.2.0`, or `1` for any 1.x |
| `ALLOW_REGISTRATION` | `true` | Whether anyone can sign up; set `false` to make it invite-only |
| `BACKUP_EVERY` | `24` | Hours between automatic backups; `off` turns them off |
| `BACKUP_KEEP` | `7` | How many backups to keep |

[Setup and configuration](docs/configuration.md) lists every setting, and covers running without Docker and behind a reverse proxy.

### Upgrading

Read the [release notes](https://github.com/sanitydub/inkwell/releases), then, in your `inkwell` folder:

```bash
docker compose pull
docker compose up -d
```

Your notes carry over. To go back to an earlier release, set `INKWELL_VERSION` to it in `.env` and run the same two commands. The version you're running is shown at the bottom of **Settings**.

## Install on your phone

Open Inkwell on your phone, then:

- **iPhone or iPad:** in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** in Chrome, tap **⋮**, then **Install app**.

It gets its own icon and opens full-screen. On Android, a long press on the icon offers **New note** and **Today's note**, and Inkwell joins the **Share** menu, so you can save links, text and photos from other apps. Your notes stay on your server and are never stored on the phone. Installing needs HTTPS; over plain `http://`, the icon opens like a bookmark.

## Backups

Inkwell backs up everything (notes, accounts, history and files) once a day, and keeps the newest 7. Admins can **Back up now** or download any backup from **Settings → Backups**.

Backups are saved next to your notes, so they won't survive the disk itself failing. Download one now and then, or point `BACKUP_DIR` at another disk ([how](docs/configuration.md#backups)).

**To restore a backup:**

1. Stop Inkwell: `docker compose stop`.
2. Replace `inkwell.db` and the `attachments` folder in the data folder with the ones from the backup. The [details](docs/configuration.md#restoring-a-backup) cover Docker's data volume.
3. Start Inkwell: `docker compose start`.

To take your notes to another app, use **Export all notes** at the bottom of the sidebar. You get a zip of Markdown files that Obsidian and most note apps can open.

## Learn more

- [User guide](docs/guide.md): formatting, keyboard shortcuts, the Today note, version history, importing, and Settings
- [Setup and configuration](docs/configuration.md): every setting, HTTPS, running without Docker, and backups in depth
- [API](docs/api.md): use your notes from scripts and other apps with personal API tokens
- [Development](docs/development.md): build, test and release Inkwell

## License

Inkwell is free software under the [GNU Affero General Public License v3.0 or later](LICENSE). If you run a modified version for other people over a network, you must offer them its source code.
