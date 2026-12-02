import { describe, expect, it } from 'vitest';
import { signUp } from '../setup/client';

// Today's note: one note per day, titled with the date, kept in a "Daily notes" notebook.

describe('today’s note', () => {
	it('creates the day’s note the first time and reopens it after', async () => {
		const me = await signUp();
		const first = await me.post('/api/today', { date: '2026-12-02' });
		expect(first.status).toBe(201);
		expect(first.body.created).toBe(true);
		expect(first.body.note.title).toBe('2026-12-02');

		await me.patch(`/api/notes/${first.body.note.id}`, { content: 'Dentist at 3' });
		const again = await me.post('/api/today', { date: '2026-12-02' });
		expect(again.status).toBe(200);
		expect(again.body.created).toBe(false);
		expect(again.body.note.id).toBe(first.body.note.id);
		expect(again.body.note.content).toBe('Dentist at 3');
	});

	it('keeps daily notes in one “Daily notes” notebook', async () => {
		const me = await signUp();
		const a = (await me.post('/api/today', { date: '2026-12-01' })).body.note;
		const b = (await me.post('/api/today', { date: '2026-12-02' })).body.note;
		expect(a.notebookId).toBeTruthy();
		expect(b.notebookId).toBe(a.notebookId);
		const books = (await me.get('/api/notebooks')).body.notebooks;
		expect(books.map((n: { name: string }) => n.name)).toEqual(['Daily notes']);
	});

	it('uses an existing note with that title, even outside the notebook', async () => {
		const me = await signUp();
		const mine = (await me.post('/api/notes', { title: '2026-11-30', content: 'Written by hand' })).body;
		const res = await me.post('/api/today', { date: '2026-11-30' });
		expect(res.body.note.id).toBe(mine.id);
	});

	it('starts a fresh note if that day’s note is in the trash', async () => {
		const me = await signUp();
		const old = (await me.post('/api/today', { date: '2026-11-29' })).body.note;
		await me.patch(`/api/notes/${old.id}`, { trashed: true });
		const res = await me.post('/api/today', { date: '2026-11-29' });
		expect(res.body.created).toBe(true);
		expect(res.body.note.id).not.toBe(old.id);
	});

	it('does not mix up two people’s daily notes', async () => {
		const alice = await signUp('alice');
		const bob = await signUp('bob');
		const a = (await alice.post('/api/today', { date: '2026-12-02' })).body.note;
		const b = (await bob.post('/api/today', { date: '2026-12-02' })).body.note;
		expect(b.id).not.toBe(a.id);
	});

	it('refuses dates that aren’t real', async () => {
		const me = await signUp();
		for (const date of ['2026-02-30', '02/12/2026', 'today', '', 20261202]) {
			expect((await me.post('/api/today', { date })).status).toBe(400);
		}
	});
});
