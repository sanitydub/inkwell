import { describe, expect, it } from 'vitest';
import { Client } from '../setup/client';

// Installing Inkwell to a phone's home screen needs the app description file, its icons and the
// offline helper (service worker) to be served.

describe('install as an app', () => {
	it('serves the app description with its icons', async () => {
		const c = new Client();
		const res = await c.get('/manifest.webmanifest');
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toContain('manifest+json');
		const manifest = res.body;
		expect(manifest.name).toBe('Inkwell');
		expect(manifest.display).toBe('standalone');
		const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
		expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
		for (const icon of manifest.icons) expect((await c.get(icon.src)).status).toBe(200);
		const shortcuts = manifest.shortcuts.map((s: { url: string }) => s.url);
		expect(shortcuts).toEqual(['/?new', '/?today']);
		for (const s of manifest.shortcuts) expect((await c.get(s.icons[0].src)).status).toBe(200);
	});

	it('links the description and the iPhone icon from every page', async () => {
		const page = (await new Client().get('/login')).body as string;
		expect(page).toContain('rel="manifest"');
		expect(page).toContain('rel="apple-touch-icon"');
	});

	it('serves the offline helper', async () => {
		const res = await new Client().get('/service-worker.js');
		expect(res.status).toBe(200);
		expect(String(res.headers.get('content-type'))).toContain('javascript');
	});

	it('says which version is running', async () => {
		const res = await new Client().get('/api/health');
		expect(res.body).toEqual({ ok: true, version: 'development' });
	});
});
