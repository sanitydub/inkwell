
// Makes Inkwell installable and quick to open: the app's own code, styles, fonts and icons are
// kept on the device and served from there. Notes, pages and everything under /api always come
// from the server, so nothing private is stored and nothing goes stale. Without a connection,
// opening the app shows a short "you're offline" page instead of the browser's error.
//
// It also receives things shared from the phone's Share menu (see src/lib/capture.ts).

import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { asset } from '$app/paths';
import { SHARE_CACHE, SHARE_KEY } from '#lib/capture.ts';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `inkwell-${version}`;
// Everything Vite built plus the static folder (fonts are bundled into the build), as URL paths.
const ASSETS = new Set([...immutable, ...assets].map(({ path }) => asset(path as never)));

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll([...ASSETS]))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	// Drop caches from earlier versions of the app.
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE && key !== SHARE_CACHE).map((key) => caches.delete(key)))
			)
			.then(() => sw.clients.claim())
	);
});

const OFFLINE_PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<title>Offline – Inkwell</title>
<style>
	body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; box-sizing: border-box;
		font: 16px/1.5 system-ui, sans-serif; background: #f3f5f2; color: #1d2420; text-align: center; }
	@media (prefers-color-scheme: dark) { body { background: #161718; color: #e1e2e4; } }
	h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
	p { margin: 0 0 1.25rem; opacity: 0.75; }
	button { font: inherit; padding: 0.5rem 1rem; border-radius: 6px; border: 1px solid currentColor; background: none; color: inherit; }
</style>
<main>
	<h1>You’re offline</h1>
	<p>Inkwell needs a connection to your server to open your notes.</p>
	<button onclick="location.reload()">Try again</button>
</main>
</html>`;

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	// Something shared from the phone's Share menu (the manifest's share_target). Keep it on the
	// device for a moment and open the app, which asks whether to save it as a note.
	if (request.method === 'POST' && url.pathname === '/share') {
		event.respondWith(
			(async () => {
				try {
					const form = await request.formData();
					const cache = await caches.open(SHARE_CACHE);
					await cache.put(SHARE_KEY, new Response(form));
				} catch {
					/* nothing usable was shared; just open the app */
				}
				return Response.redirect(new URL('/?share', sw.location.origin).href, 303);
			})()
		);
		return;
	}

	if (request.method !== 'GET') return;

	if (ASSETS.has(url.pathname)) {
		event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request)));
		return;
	}

	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(
				() => new Response(OFFLINE_PAGE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })
			)
		);
	}
	// Everything else (API calls, attachments, page data) goes to the network as usual.
});
