import { describe, expect, it } from 'vitest';
import { signUp } from '../setup/client';

// Version history: earlier versions are kept, and any of them can be put back (and that undone).

describe('version history', () => {
	it('keeps the earlier text when a note is edited', async () => {
		const me = await signUp();
		const note = (await me.post('/api/notes', { title: 'Poem', content: 'First draft' })).body;
		await me.patch(`/api/notes/${note.id}`, { content: 'Second draft' });

		const versions = (await me.get(`/api/notes/${note.id}/versions`)).body.versions;
		expect(versions).toHaveLength(1);
		const old = (await me.get(`/api/notes/${note.id}/versions/${versions[0].id}`)).body;
		expect(old.content ?? old.version?.content).toBe('First draft');
	});

	it('does not keep a version for every keystroke', async () => {
		const me = await signUp();
		const note = (await me.post('/api/notes', { content: 'a' })).body;
		for (const text of ['ab', 'abc', 'abcd', 'abcde']) await me.patch(`/api/notes/${note.id}`, { content: text });
		expect((await me.get(`/api/notes/${note.id}/versions`)).body.versions).toHaveLength(1);
	});

	it('keeps a version before a big change, such as deleting most of a note', async () => {
		const me = await signUp();
		const long = 'A long paragraph. '.repeat(40);
		const note = (await me.post('/api/notes', { content: 'start' })).body;
		await me.patch(`/api/notes/${note.id}`, { content: long });
		await me.patch(`/api/notes/${note.id}`, { content: 'oops' });

		const versions = (await me.get(`/api/notes/${note.id}/versions`)).body.versions;
		expect(versions).toHaveLength(2);
		// Both edits can land in the same millisecond, so don't rely on which version is listed first.
		const contents = await Promise.all(
			versions.map(async (v: { id: string }) => {
				const full = (await me.get(`/api/notes/${note.id}/versions/${v.id}`)).body;
				return full.content ?? full.version?.content;
			})
		);
		expect(contents).toContain(long);
	});

	it('restores a version, and the restore can be undone', async () => {
		const me = await signUp();
		const note = (await me.post('/api/notes', { title: 'Letter', content: 'Dear Sam' })).body;
		await me.patch(`/api/notes/${note.id}`, { title: 'Letter v2', content: 'Dear Alex' });
		const [v1] = (await me.get(`/api/notes/${note.id}/versions`)).body.versions;

		const restored = await me.post(`/api/notes/${note.id}/versions/${v1.id}/restore`);
		expect(restored.status).toBe(200);
		expect(restored.body.note.title).toBe('Letter');
		expect(restored.body.note.content).toBe('Dear Sam');

		const versions = (await me.get(`/api/notes/${note.id}/versions`)).body.versions;
		const contents = await Promise.all(
			versions.map(async (v: { id: string }) => {
				const full = (await me.get(`/api/notes/${note.id}/versions/${v.id}`)).body;
				return full.content ?? full.version?.content;
			})
		);
		expect(contents).toContain('Dear Alex'); // what the restore replaced is kept
	});

	it('hides one person’s history from another', async () => {
		const alice = await signUp('alice');
		const bob = await signUp('bob');
		const note = (await alice.post('/api/notes', { content: 'one' })).body;
		await alice.patch(`/api/notes/${note.id}`, { content: 'two' });
		expect((await bob.get(`/api/notes/${note.id}/versions`)).status).toBe(404);
	});
});
