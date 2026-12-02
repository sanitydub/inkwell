import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/http.ts';
import { backupStatus, createBackup } from '#lib/server/backups.ts';

// Admins only. GET: backup settings and the backups kept. POST: make a backup now.
export const GET: RequestHandler = (event) => {
	requireAdmin(event);
	return json(backupStatus());
};

export const POST: RequestHandler = (event) => {
	requireAdmin(event);
	try {
		return json(createBackup('manual'), { status: 201 });
	} catch (err) {
		error(500, `The backup failed: ${err instanceof Error ? err.message : String(err)}`);
	}
};
