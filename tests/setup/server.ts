import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

// Starts the built app once for all API tests, with an empty database in a temporary folder that
// is deleted afterwards. Run `npm run build` first (`npm test` does it for you).

declare module 'vitest' {
	export interface ProvidedContext {
		baseUrl: string;
		admin: { username: string; password: string };
		dataDir: string;
	}
}

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const srv = createServer();
		srv.listen(0, () => {
			const { port } = srv.address() as { port: number };
			srv.close(() => resolve(port));
		});
		srv.on('error', reject);
	});
}

export default async function setup(project: TestProject) {
	if (!existsSync('build/index.js')) {
		throw new Error('The app isn’t built yet. Run `npm test`, or `npm run build` and then `npx vitest`.');
	}
	const dataDir = mkdtempSync(join(tmpdir(), 'inkwell-test-'));
	const port = await freePort();
	const baseUrl = `http://localhost:${port}`;

	const server: ChildProcess = spawn(process.execPath, ['build'], {
		env: {
			...process.env,
			DATA_DIR: dataDir,
			PORT: String(port),
			ORIGIN: baseUrl,
			// Each test client sends its own X-Forwarded-For address, so per-IP rate limits don't
			// spill over from one test into another.
			ADDRESS_HEADER: 'x-forwarded-for',
			BODY_SIZE_LIMIT: '25M',
			// Backups go in DATA_DIR/backups; keep few so the tests can see old ones being deleted.
			BACKUP_EVERY: '24',
			BACKUP_KEEP: '3'
		},
		stdio: ['ignore', 'ignore', 'pipe']
	});
	let stderr = '';
	server.stderr?.on('data', (chunk) => (stderr += chunk));

	const deadline = Date.now() + 15_000;
	for (;;) {
		try {
			const res = await fetch(`${baseUrl}/api/health`, { headers: { 'x-forwarded-for': '127.0.0.1' } });
			if (res.ok) break;
		} catch {
			// not listening yet
		}
		if (server.exitCode !== null || Date.now() > deadline) {
			server.kill();
			throw new Error(`The test server didn’t start.\n${stderr}`);
		}
		await new Promise((r) => setTimeout(r, 100));
	}

	// The first account on a server becomes its admin, so create it here, before any test runs.
	const admin = { username: 'admin', password: 'admin password 1' };
	const res = await fetch(`${baseUrl}/api/auth/register`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: baseUrl, 'x-forwarded-for': '127.0.0.2' },
		body: JSON.stringify(admin)
	});
	if (res.status !== 201) throw new Error(`Couldn’t create the admin account: ${res.status} ${await res.text()}`);

	project.provide('baseUrl', baseUrl);
	project.provide('admin', admin);
	project.provide('dataDir', dataDir);

	return () => {
		server.kill();
		rmSync(dataDir, { recursive: true, force: true });
	};
}
