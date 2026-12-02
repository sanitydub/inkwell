import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/http.ts';
import { backupZip } from '#lib/server/backups.ts';

// GET /api/admin/backups/:name: one backup as a zip, to keep a copy somewhere else. Admins only.
export const GET: RequestHandler = (event) => {
	requireAdmin(event);
	const zip = backupZip(event.params.name);
	if (!zip) error(404, 'That backup doesn’t exist any more.');
	return new Response(new Uint8Array(zip), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="${event.params.name}.zip"`,
			'content-length': String(zip.length),
			'cache-control': 'no-store'
		}
	});
};
