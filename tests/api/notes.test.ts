import { describe, expect, it } from 'vitest';
import { signUp } from '../setup/client';

// Writing, saving, finding and organising notes.

describe('notes', () => {
	it('creates, saves and reopens a note', async () => {
		const me = await signUp();
		const created = await me.post('/api/notes', { title: 'Shopping', content: 'Milk\nEggs' });
		expect(created.status).toBe(201);
		const id = created.body.id;

		const saved = await me.patch(`/api/notes/${id}`, { content: 'Milk\nEggs\nBread' });
		expect(saved.status).toBe(200);

		const reopened = await me.get(`/api/notes/${id}`);
		expect(reopened.body.title).toBe('Shopping');
		expect(reopened.body.content).toBe('Milk\nEggs\nBread');
	});

	it('keeps each person’s notes private', async () => {
		const alice = await signUp('alice');
		const bob = await signUp('bob');
		const note = (await alice.post('/api/notes', { title: 'Diary', content: 'secret words' })).body;

		expect((await bob.get(`/api/notes/${note.id}`)).status).toBe(404);
		expect((await bob.patch(`/api/notes/${note.id}`, { content: 'hacked' })).status).toBe(404);
		expect((await bob.delete(`/api/notes/${note.id}`)).status).toBe(404);
		expect((await bob.get('/api/notes?q=secret')).body.notes).toHaveLength(0);
		expect((await alice.get(`/api/notes/${note.id}`)).body.content).toBe('secret words');
	});

	it('finds notes by words in them, including the start of a word', async () => {
		const me = await signUp();
		await me.post('/api/notes', { title: 'Trip', content: 'Book the ferry to Bergen' });
		await me.post('/api/notes', { title: 'Recipes', content: 'Pancakes with blueberries' });

		const found = (await me.get('/api/notes?q=ferry')).body.notes;
		expect(found.map((n: { title: string }) => n.title)).toEqual(['Trip']);
		const prefix = (await me.get('/api/notes?q=blueb')).body.notes;
		expect(prefix.map((n: { title: string }) => n.title)).toEqual(['Recipes']);
		expect((await me.get('/api/notes?q=zebra')).body.notes).toHaveLength(0);
	});

	it('picks up #tags, including nested ones, but not inside code', async () => {
		const me = await signUp();
		const note = (await me.post('/api/notes', { title: 'Plan', content: 'Do it #work and #project/inkwell\n`#notatag`' })).body;
		expect(note.tags.sort()).toEqual(['project/inkwell', 'work']);

		const tags = (await me.get('/api/tags')).body.tags.map((t: { name?: string; tag?: string }) => t.name ?? t.tag);
		expect(tags.sort()).toEqual(['project/inkwell', 'work']);
		expect((await me.get('/api/notes?tag=project')).body.notes).toHaveLength(1);
		expect((await me.get('/api/notes?tag=work')).body.notes).toHaveLength(1);
	});

	it('pins notes to the top', async () => {
		const me = await signUp();
		const first = (await me.post('/api/notes', { title: 'Older' })).body;
		await me.post('/api/notes', { title: 'Newer' });
		await me.patch(`/api/notes/${first.id}`, { pinned: true });

		const list = (await me.get('/api/notes')).body.notes;
		expect(list[0].title).toBe('Older');
		expect((await me.get('/api/notes?view=pinned')).body.notes).toHaveLength(1);
	});

	it('moves notes to the trash, restores them, and deletes them for good', async () => {
		const me = await signUp();
		const a = (await me.post('/api/notes', { title: 'A' })).body;
		const b = (await me.post('/api/notes', { title: 'B' })).body;

		await me.patch(`/api/notes/${a.id}`, { trashed: true });
		await me.patch(`/api/notes/${b.id}`, { trashed: true });
		expect((await me.get('/api/notes')).body.notes).toHaveLength(0);
		expect((await me.get('/api/notes?view=trash')).body.notes).toHaveLength(2);

		await me.patch(`/api/notes/${a.id}`, { trashed: false });
		expect((await me.get('/api/notes')).body.notes.map((n: { title: string }) => n.title)).toEqual(['A']);

		expect((await me.delete('/api/trash')).body.deleted).toBe(1);
		expect((await me.get(`/api/notes/${b.id}`)).status).toBe(404);
		expect((await me.get(`/api/notes/${a.id}`)).status).toBe(200);
	});

	it('groups notes in notebooks, and keeps the notes when a notebook is deleted', async () => {
		const me = await signUp();
		const book = (await me.post('/api/notebooks', { name: 'Work' })).body;
		const bookId = book.id ?? book.notebook?.id;
		const note = (await me.post('/api/notes', { title: 'Meeting', notebookId: bookId })).body;
		await me.post('/api/notes', { title: 'Loose' });

		const inBook = (await me.get(`/api/notes?notebook=${bookId}`)).body.notes;
		expect(inBook.map((n: { title: string }) => n.title)).toEqual(['Meeting']);

		expect((await me.delete(`/api/notebooks/${bookId}`)).status).toBeLessThan(300);
		const kept = (await me.get(`/api/notes/${note.id}`)).body;
		expect(kept.notebookId).toBeNull();
	});

	it('sorts by title when asked', async () => {
		const me = await signUp();
		for (const title of ['Banana', 'apple', 'Cherry']) await me.post('/api/notes', { title });
		const list = (await me.get('/api/notes?sort=title&order=asc')).body.notes;
		expect(list.map((n: { title: string }) => n.title)).toEqual(['apple', 'Banana', 'Cherry']);
	});

	it('links notes with [[wiki-links]] and lists backlinks', async () => {
		const me = await signUp();
		const target = (await me.post('/api/notes', { title: 'Inkwell' })).body;
		await me.post('/api/notes', { title: 'Ideas', content: 'See [[inkwell|the app]] for more' });

		const links = (await me.get(`/api/notes/${target.id}/backlinks`)).body.backlinks;
		expect(links).toHaveLength(1);
		expect(links[0].title).toBe('Ideas');
	});

	it('offers to update links when a note is renamed', async () => {
		const me = await signUp();
		const target = (await me.post('/api/notes', { title: 'Old name' })).body;
		const linker = (await me.post('/api/notes', { title: 'Index', content: 'Go to [[Old name#Part 2]]' })).body;

		await me.patch(`/api/notes/${target.id}`, { title: 'New name' });
		expect((await me.post(`/api/notes/${target.id}/relink`, { from: 'Old name' })).status).toBe(200);
		expect((await me.get(`/api/notes/${linker.id}`)).body.content).toBe('Go to [[New name#Part 2]]');
	});

	it('refuses notes that are too long or the wrong shape', async () => {
		const me = await signUp();
		expect((await me.post('/api/notes', { title: 42 })).status).toBe(400);
		expect((await me.post('/api/notes', { content: 'x'.repeat(5_000_001) })).status).toBe(413);
	});
});
