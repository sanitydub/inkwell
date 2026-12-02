import { describe, expect, it } from 'vitest';
import { Client, signUp } from '../setup/client';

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

	it('joins the phone’s Share menu', async () => {
		const manifest = (await new Client().get('/manifest.webmanifest')).body;
		expect(manifest.share_target).toMatchObject({
			action: '/share',
			method: 'POST',
			enctype: 'multipart/form-data',
			params: { title: 'title', text: 'text', url: 'url' }
		});
		expect(manifest.share_target.params.files[0].name).toBe('files');
	});

	it('comes back to a shared link after signing in', async () => {
		const me = await signUp('next');
		const res = await me.get(`/login?${new URLSearchParams({ next: '/?share&url=https%3A%2F%2Fexample.com' })}`);
		expect(res.status).toBe(303);
		expect(res.headers.get('location')).toBe('/?share&url=https%3A%2F%2Fexample.com');
	});

	it('never sends people to another site after signing in', async () => {
		const me = await signUp('next');
		for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
			const res = await me.get(`/login?${new URLSearchParams({ next })}`);
			expect(res.headers.get('location')).toBe('/');
		}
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
