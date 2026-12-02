import { describe, expect, inject, it } from 'vitest';
import { Client, PASSWORD, signUp, username } from '../setup/client';

// Signing up, signing in and out, changing passwords, and the limits on password guessing.

describe('accounts', () => {
	it('signs up and is signed in straight away', async () => {
		const me = await signUp();
		const res = await me.get('/api/me');
		expect(res.status).toBe(200);
		expect(res.body.user.username).toBe(me.username);
		expect(res.body.user.isAdmin).toBe(false);
	});

	it('refuses short passwords, bad usernames and taken usernames', async () => {
		const c = new Client();
		expect((await c.post('/api/auth/register', { username: username(), password: 'short' })).status).toBe(400);
		expect((await c.post('/api/auth/register', { username: 'a', password: PASSWORD })).status).toBe(400);
		const taken = await signUp();
		const again = new Client();
		expect((await again.post('/api/auth/register', { username: taken.username, password: PASSWORD })).status).toBe(409);
	});

	it('signs in with the right password only', async () => {
		const me = await signUp();
		const c = new Client();
		expect((await c.post('/api/auth/login', { username: me.username, password: 'wrong password' })).status).toBe(401);
		expect(c.cookie).toBe('');
		const ok = await c.post('/api/auth/login', { username: me.username, password: PASSWORD });
		expect(ok.status).toBe(200);
		expect((await c.get('/api/me')).body.user.id).toBe(me.userId);
	});

	it('needs a sign-in to see notes', async () => {
		const res = await new Client().get('/api/notes');
		expect(res.status).toBe(401);
	});

	it('signs out', async () => {
		const me = await signUp();
		const session = me.cookie;
		expect((await me.post('/api/auth/logout')).status).toBe(204);
		// The old session no longer works, even if someone kept a copy of the cookie.
		const copy = new Client();
		copy.cookie = session;
		expect((await copy.get('/api/me')).status).toBe(401);
	});

	it('changes the password and signs out other devices', async () => {
		const me = await signUp();
		const laptop = new Client();
		await laptop.post('/api/auth/login', { username: me.username, password: PASSWORD });

		expect((await me.post('/api/me/password', { currentPassword: 'not it at all', newPassword: 'new password 1' })).status).toBe(400);
		const res = await me.post('/api/me/password', { currentPassword: PASSWORD, newPassword: 'new password 1' });
		expect(res.status).toBe(200);
		expect(res.body.otherSessionsSignedOut).toBe(1);

		expect((await me.get('/api/me')).status).toBe(200);
		expect((await laptop.get('/api/me')).status).toBe(401);
		const fresh = new Client();
		expect((await fresh.post('/api/auth/login', { username: me.username, password: PASSWORD })).status).toBe(401);
		expect((await fresh.post('/api/auth/login', { username: me.username, password: 'new password 1' })).status).toBe(200);
	});

	it('blocks sign-in for an account after 10 wrong passwords, even with the right one', async () => {
		const me = await signUp();
		for (let i = 0; i < 10; i++) {
			const attacker = new Client(); // a new address each time, so only the per-account limit applies
			expect((await attacker.post('/api/auth/login', { username: me.username, password: `guess ${i} guess` })).status).toBe(401);
		}
		const res = await new Client().post('/api/auth/login', { username: me.username, password: PASSWORD });
		expect(res.status).toBe(429);
		expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
	});

	it('allows at most 5 new accounts an hour from one address', async () => {
		const c = new Client();
		for (let i = 0; i < 5; i++) {
			const fresh = new Client();
			Object.defineProperty(fresh, 'ip', { value: c.ip });
			expect((await fresh.post('/api/auth/register', { username: username('burst'), password: PASSWORD })).status).toBe(201);
		}
		expect((await c.post('/api/auth/register', { username: username('burst'), password: PASSWORD })).status).toBe(429);
	});

	it('refuses changes sent from another website', async () => {
		const me = await signUp();
		const res = await me.request('POST', '/api/notes', { title: 'x' }, { origin: 'https://evil.example' });
		expect(res.status).toBe(403);
	});
});

describe('admin', () => {
	const signInAdmin = async () => {
		const admin = new Client();
		const res = await admin.post('/api/auth/login', inject('admin'));
		expect(res.status).toBe(200);
		expect(res.body.user.isAdmin).toBe(true);
		return admin;
	};

	it('only lets admins manage accounts', async () => {
		const me = await signUp();
		expect((await me.get('/api/admin/users')).status).toBe(403);
	});

	it('adds an account, resets its password and deletes it with its notes', async () => {
		const admin = await signInAdmin();
		const name = username('invited');
		const created = await admin.post('/api/admin/users', { username: name, password: 'first password' });
		expect(created.status).toBe(201);
		const id = created.body.id ?? created.body.user?.id;
		expect(id).toBeTruthy();

		const person = new Client();
		expect((await person.post('/api/auth/login', { username: name, password: 'first password' })).status).toBe(200);
		await person.post('/api/notes', { title: 'Mine' });

		expect((await admin.patch(`/api/admin/users/${id}`, { password: 'second password' })).status).toBe(200);
		expect((await person.get('/api/me')).status).toBe(401); // reset signs them out everywhere

		expect((await admin.delete(`/api/admin/users/${id}`)).status).toBe(204);
		const users = (await admin.get('/api/admin/users')).body.users as { username: string }[];
		expect(users.some((u) => u.username === name)).toBe(false);
	});

	it('always keeps at least one admin', async () => {
		const admin = await signInAdmin();
		const me = (await admin.get('/api/me')).body.user;
		const res = await admin.patch(`/api/admin/users/${me.id}`, { isAdmin: false });
		expect(res.status).toBeGreaterThanOrEqual(400);
		expect((await admin.get('/api/me')).body.user.isAdmin).toBe(true);
	});
});
