import { describe, expect, it } from 'vitest';
import { signUp } from '../setup/client';

// Attachments, export and import.

const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

function form(files: { name: string; type: string; data: BlobPart }[]) {
	const body = new FormData();
	for (const f of files) body.append('files', new Blob([f.data], { type: f.type }), f.name);
	return body;
}

describe('attachments', () => {
	it('uploads an image that only its owner can open', async () => {
		const me = await signUp();
		const up = await me.post('/api/attachments', form([{ name: 'dot.png', type: 'image/png', data: PNG }]));
		expect(up.status).toBeLessThan(300);
		const file = (up.body.attachments ?? up.body.files ?? up.body)[0];
		expect(file.markdown).toContain('dot.png');

		const own = await me.get(file.url);
		expect(own.status).toBe(200);
		expect(Buffer.from(own.body as ArrayBuffer).equals(PNG)).toBe(true);

		const other = await signUp();
		expect((await other.get(file.url)).status).toBe(404);
	});
});

describe('export and import', () => {
	it('exports notes as a zip that imports back into another account', async () => {
		const me = await signUp();
		const book = (await me.post('/api/notebooks', { name: 'Travel' })).body;
		await me.post('/api/notes', { title: 'Packing', content: 'Passport #trip', notebookId: book.id ?? book.notebook?.id });
		await me.post('/api/notes', { title: 'Loose note', content: 'Just text' });

		const zip = await me.get('/api/export');
		expect(zip.status).toBe(200);
		const bytes = Buffer.from(zip.body as ArrayBuffer);
		expect(bytes.subarray(0, 2).toString()).toBe('PK'); // a zip file

		const other = await signUp();
		const imported = await other.post('/api/import', form([{ name: 'export.zip', type: 'application/zip', data: bytes }]));
		expect(imported.status).toBeLessThan(300);

		const notes = (await other.get('/api/notes?sort=title&order=asc')).body.notes;
		expect(notes.map((n: { title: string }) => n.title)).toEqual(['Loose note', 'Packing']);
		const notebooks = (await other.get('/api/notebooks')).body.notebooks;
		expect(notebooks.map((n: { name: string }) => n.name)).toEqual(['Travel']);
		const packing = (await other.get(`/api/notes/${notes[1].id}`)).body;
		expect(packing.content).toBe('Passport #trip');
	});

	it('imports a Markdown file, taking the title from its front matter', async () => {
		const me = await signUp();
		const md = '---\ntitle: Garden plan\npinned: true\n---\nTomatoes and #herbs';
		const res = await me.post('/api/import', form([{ name: 'garden.md', type: 'text/markdown', data: md }]));
		expect(res.status).toBeLessThan(300);
		const [note] = (await me.get('/api/notes')).body.notes;
		expect(note.title).toBe('Garden plan');
		expect(note.pinned).toBe(true);
	});
});
