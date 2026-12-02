import { describe, expect, it } from 'vitest';
import { Client, signUp } from '../setup/client';

// Personal API tokens: keys that let scripts and other apps use your notes.

describe('API tokens', () => {
	it('a read & write token can read and add notes', async () => {
		const me = await signUp();
		const made = await me.post('/api/me/tokens', { name: 'Script', scope: 'write', expiresInDays: 30 });
		expect(made.status).toBe(201);
		const script = new Client(made.body.secret);

		expect((await script.post('/api/notes', { title: 'From a script' })).status).toBe(201);
		const list = (await script.get('/api/notes')).body.notes;
		expect(list.map((n: { title: string }) => n.title)).toEqual(['From a script']);
	});

	it('a read-only token cannot change anything', async () => {
		const me = await signUp();
		const { secret } = (await me.post('/api/me/tokens', { name: 'Reader', scope: 'read', expiresInDays: null })).body;
		const reader = new Client(secret);
		expect((await reader.get('/api/notes')).status).toBe(200);
		expect((await reader.post('/api/notes', { title: 'nope' })).status).toBe(403);
	});

	it('tokens cannot change passwords, tokens or accounts', async () => {
		const me = await signUp();
		const { secret } = (await me.post('/api/me/tokens', { name: 'Script', scope: 'write', expiresInDays: 90 })).body;
		const script = new Client(secret);
		expect((await script.get('/api/me/tokens')).status).toBe(403);
		expect((await script.post('/api/me/password', { currentPassword: 'x', newPassword: 'yyyyyyyy' })).status).toBe(403);
		expect((await script.get('/api/admin/users')).status).toBe(403);
	});

	it('a revoked token stops working at once', async () => {
		const me = await signUp();
		const { token, secret } = (await me.post('/api/me/tokens', { name: 'Old', scope: 'write', expiresInDays: 365 })).body;
		const script = new Client(secret);
		expect((await script.get('/api/notes')).status).toBe(200);
		expect((await me.delete(`/api/me/tokens/${token.id}`)).status).toBeLessThan(300);
		expect((await script.get('/api/notes')).status).toBe(401);
	});

	it('never shows the secret again after creating it', async () => {
		const me = await signUp();
		const { secret } = (await me.post('/api/me/tokens', { name: 'Once', scope: 'read', expiresInDays: 30 })).body;
		const listed = JSON.stringify((await me.get('/api/me/tokens')).body);
		expect(listed).not.toContain(secret);
	});

	it('refuses made-up tokens', async () => {
		expect((await new Client('ink_not_a_real_token').get('/api/notes')).status).toBe(401);
	});
});
