import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, inject, it } from 'vitest';
import { Client, signUp } from '../setup/client';

// Backups: a full copy of the database and attachments, made on a schedule or on demand, with
// only the newest few kept. The test server keeps 3 (BACKUP_KEEP=3) in DATA_DIR/backups.

const backupsDir = () => join(inject('dataDir'), 'backups');

async function signInAdmin() {
	const admin = new Client();
	expect((await admin.post('/api/auth/login', inject('admin'))).status).toBe(200);
	return admin;
}

describe('backups', () => {
	it('are for admins only', async () => {
		const me = await signUp();
		expect((await me.get('/api/admin/backups')).status).toBe(403);
		expect((await me.post('/api/admin/backups')).status).toBe(403);
		expect((await new Client().get('/api/admin/backups')).status).toBe(401);
	});

	it('shows the backup settings', async () => {
		const admin = await signInAdmin();
		const status = (await admin.get('/api/admin/backups')).body;
		expect(status.everyHours).toBe(24);
		expect(status.keep).toBe(3);
		expect(status.directory).toBe(backupsDir());
	});

	it('copies every note and attachment, and the copy opens on its own', async () => {
		const admin = await signInAdmin();
		await admin.post('/api/notes', { title: 'Back me up', content: 'Precious words' });
		const file = new FormData();
		file.append('files', new Blob(['hello'], { type: 'text/plain' }), 'hello.txt');
		const up = (await admin.post('/api/attachments', file)).body.attachments[0];

		const res = await admin.post('/api/admin/backups');
		expect(res.status).toBe(201);
		const backup = res.body;
		expect(backup.reason).toBe('manual');
		expect(backup.notes).toBeGreaterThanOrEqual(1);
		expect(backup.attachments).toBeGreaterThanOrEqual(1);

		const folder = join(backupsDir(), backup.name);
		const db = new DatabaseSync(join(folder, 'inkwell.db'), { readOnly: true });
		const row = db.prepare('SELECT content FROM notes WHERE title = ?').get('Back me up') as { content: string };
		db.close();
		expect(row.content).toBe('Precious words');

		const copied = readdirSync(join(folder, 'attachments'), { recursive: true }).map(String);
		expect(copied.some((path) => path.endsWith(up.id))).toBe(true);
	});

	it('keeps only the newest backups', async () => {
		const admin = await signInAdmin();
		const names: string[] = [];
		for (let i = 0; i < 5; i++) names.push((await admin.post('/api/admin/backups')).body.name);

		const listed = (await admin.get('/api/admin/backups')).body.backups.map((b: { name: string }) => b.name);
		expect(listed).toEqual(names.slice(-3).reverse());
		expect(existsSync(join(backupsDir(), names[0]))).toBe(false);
		// Nothing half-written is left behind.
		expect(readdirSync(backupsDir()).filter((n) => !n.startsWith('inkwell-'))).toEqual([]);
	});

	it('downloads a backup as a zip', async () => {
		const admin = await signInAdmin();
		const { name } = (await admin.post('/api/admin/backups')).body;
		const zip = await admin.get(`/api/admin/backups/${name}`);
		expect(zip.status).toBe(200);
		expect(zip.headers.get('content-disposition')).toContain(`${name}.zip`);
		expect(Buffer.from(zip.body as ArrayBuffer).subarray(0, 2).toString()).toBe('PK');
	});

	it('refuses to download anything that isn’t a backup', async () => {
		const admin = await signInAdmin();
		expect((await admin.get('/api/admin/backups/inkwell-2000-01-01T00-00-00-000Z')).status).toBe(404);
		expect((await admin.get('/api/admin/backups/..%2Finkwell.db')).status).toBe(404);
		expect((await admin.get('/api/admin/backups/attachments')).status).toBe(404);
	});
});
