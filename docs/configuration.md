# Setup and configuration

[← Back to the README](../README.md)

- [Settings](#settings)
- [HTTPS](#https)
- [Running without Docker](#running-without-docker)
- [Building the image yourself](#building-the-image-yourself)
- [Backups](#backups)
- [Restoring a backup](#restoring-a-backup)
- [Sign-in limits](#sign-in-limits)

## Settings

With Docker, settings go in `.env`, next to `docker-compose.yml`. Run `docker compose up -d` after changing them.

| `.env` setting | Default | What it does |
| --- | --- | --- |
| `INKWELL_ORIGIN` | `http://localhost:3000` | The exact address people use, including the port, e.g. `http://homeserver:3300` or `https://notes.example.com` |
| `INKWELL_PORT` | `3000` | The port on your machine. Change it if something else already uses 3000. |
| `INKWELL_VERSION` | `latest` | Which release to run. `latest` follows every release, `1.2.0` stays on exactly that one, and `1` follows 1.x releases but not a future 2.0. |
| `ALLOW_REGISTRATION` | `true` | Whether new people can sign up. The first account always can, and admins can always add people in Settings. |
| `MAX_ATTACHMENT_SIZE` | `10M` | Largest image or file one attachment may be. Keep `BODY_SIZE_LIMIT` above it. |
| `BODY_SIZE_LIMIT` | `25M` | Largest upload or import accepted. Raise it for big imports. |
| `BACKUP_EVERY` | `24` | Hours between automatic backups. `off` or `0` turns them off. |
| `BACKUP_KEEP` | `7` | How many backups to keep. Older ones are deleted. |
| `BACKUP_DIR` | `/data/backups` | Where backups go. Best on another disk; see [Backups](#backups). |
| `ADDRESS_HEADER` | — | Set to `x-forwarded-for` behind a reverse proxy; see [HTTPS](#https). |
| `XFF_DEPTH` | `1` | How many proxies sit in front of Inkwell. |

Without Docker, the same settings are environment variables. `INKWELL_ORIGIN` is called `ORIGIN` and `INKWELL_PORT` is called `PORT`. Two more apply:

| Variable | Default | What it does |
| --- | --- | --- |
| `DATA_DIR` | `data` | Folder for the database (`inkwell.db`), attachments and backups. Created if missing. |
| `BODY_SIZE_LIMIT` | `512K` | As above, but the default is lower outside Docker. |

All server options are in the [adapter-node docs](https://svelte.dev/docs/kit/adapter-node).

## HTTPS

Plain `http://` is fine on your own home network or a private network like Tailscale. For anything else, and to [install Inkwell on a phone](../README.md#install-on-your-phone), put it behind a reverse proxy that adds HTTPS, such as Caddy, Traefik or nginx.

With [Caddy](https://caddyserver.com/), which gets certificates by itself, the whole configuration is:

```
notes.example.com {
	reverse_proxy localhost:3000
}
```

Then, in Inkwell's `.env`:

```
INKWELL_ORIGIN=https://notes.example.com
ADDRESS_HEADER=x-forwarded-for
```

`ADDRESS_HEADER` lets Inkwell see each visitor's real address. Without it, everyone appears to come from the proxy and shares one sign-in limit. Sign-in cookies are marked secure automatically over HTTPS.

## Running without Docker

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/sanitydub/inkwell.git
cd inkwell
npm ci
npm run build
DATA_DIR=./data ORIGIN=http://localhost:3000 node build
```

To upgrade, stop it, then run `git pull`, `npm ci` and `npm run build`, and start it again. To run a specific release, run `git checkout v1.2.0` before building.

## Building the image yourself

To run your own changes in Docker, build the image from the code instead of downloading it:

```bash
git clone https://github.com/sanitydub/inkwell.git
cd inkwell
cp .env.docker.example .env   # then edit .env
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Backups

Inkwell backs up the whole server by itself: every note, notebook, account, version and attachment.

- **When:** a minute after it starts, then every 15 minutes it checks whether the last automatic backup is older than `BACKUP_EVERY` hours, and makes one if so.
- **How many:** the newest `BACKUP_KEEP` are kept. Older ones are deleted, including any made with **Back up now**.
- **What's in one:** a folder named after when it was made, such as `inkwell-2026-12-02T04-35-10-123Z`, holding a copy of `inkwell.db` and of the `attachments` folder. The database copy is consistent even while people are writing.
- **Space:** attachments never change once uploaded, so on the same disk they're shared between backups rather than copied, and unchanged files take no extra space.
- **Where:** `/data/backups` in Docker (`DATA_DIR/backups` otherwise), unless you set `BACKUP_DIR`.

Admins can see backups, make one now, and download any of them as a zip in **Settings → Backups**.

**Keep a copy on another disk.** Backups next to your notes protect against mistakes and a damaged database, but not against losing the disk. Either download a backup now and then, or mount a second disk for them. With Docker, uncomment the backup line under `volumes:` in `docker-compose.yml` and point it at the other disk:

```yaml
    volumes:
      - inkwell-data:/data
      - /mnt/usb/inkwell-backups:/backups
```

Then set `BACKUP_DIR=/backups` in `.env` and run `docker compose up -d`.

Backups hold every account's notes and password hashes, so keep them private.

## Restoring a backup

Restoring replaces everything on the server with the backup. The steps below keep the current data in a `before-restore` folder first, in case you change your mind.

**With Docker, from a backup on the server.** Find its name in **Settings → Backups** or with `docker compose exec inkwell ls /data/backups`. Then, in your `inkwell` folder (replace the name):

```bash
docker compose stop
docker compose run --rm --entrypoint sh inkwell -c '
  cd /data && mkdir -p before-restore &&
  mv inkwell.db* attachments before-restore/ 2>/dev/null
  cp -R backups/inkwell-2026-12-02T04-35-10-123Z/inkwell.db backups/inkwell-2026-12-02T04-35-10-123Z/attachments /data/'
docker compose start
```

**With Docker, from a downloaded backup.** Unzip it in your `inkwell` folder, which gives a folder named like the backup. Then:

```bash
docker compose stop
docker compose run --rm -v "$PWD/inkwell-2026-12-02T04-35-10-123Z:/restore:ro" --entrypoint sh inkwell -c '
  cd /data && mkdir -p before-restore &&
  mv inkwell.db* attachments before-restore/ 2>/dev/null
  cp -R /restore/inkwell.db /restore/attachments /data/'
docker compose start
```

**Without Docker:**

1. Stop Inkwell.
2. In `DATA_DIR`, move `inkwell.db` (and `inkwell.db-wal` and `inkwell.db-shm`, if present) and the `attachments` folder somewhere safe.
3. Copy `inkwell.db` and `attachments` from the backup into `DATA_DIR`.
4. Start Inkwell.

## Sign-in limits

To slow down password guessing:

- Sign-in for a username is blocked for 15 minutes after 10 wrong passwords.
- An address is blocked for 15 minutes after 20 failed sign-ins, including wrong API tokens.
- An address can create at most 5 accounts an hour.

The counters reset when the server restarts.
