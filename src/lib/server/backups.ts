import {
	copyFileSync,
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { BACKUP_DIR, BACKUP_EVERY, BACKUP_KEEP } from '$app/env/private';
import { dataDirectory, getDb } from './db';
import { createZip, type ZipEntry } from './zip';
import { backupDue } from './backup-due';
import type { Backup, BackupStatus } from '#lib/types.ts';

// Automatic backups. Each backup is a folder holding a consistent copy of the database
// (SQLite's VACUUM INTO, safe while the app is running) and of the attachments folder. Attachment
// files never change once written, so they're hard-linked when the backup folder is on the same
// disk: unchanged files take no extra space. Older backups are deleted so BACKUP_KEEP remain.

const NAME = /^inkwell-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d{3})?Z$/;
const INFO_FILE = 'backup.json';
const CHECK_EVERY_MS = 15 * 60_000;
const FIRST_CHECK_MS = 60_000;

export const backupDirectory = () => (BACKUP_DIR ? resolve(BACKUP_DIR) : join(dataDirectory(), 'backups'));

let running = false;
let lastError: { at: number; message: string } | null = null;

const folderName = (at: number) => `inkwell-${new Date(at).toISOString().replace(/:/g, '-').replace('.', '-')}`;

/** Every file under `dir`, as paths relative to it. */
function filesIn(dir: string, base = dir): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return filesIn(path, base);
		return entry.isFile() ? [relative(base, path)] : [];
	});
}

/** Hard-links each file into `to`, or copies it when linking isn't possible (another disk). */
function linkOrCopy(from: string, to: string) {
	for (const file of filesIn(from)) {
		const target = join(to, file);
		mkdirSync(join(target, '..'), { recursive: true });
		try {
			linkSync(join(from, file), target);
		} catch {
			copyFileSync(join(from, file), target);
		}
	}
}

function folderSize(dir: string) {
	return filesIn(dir).reduce((sum, file) => sum + statSync(join(dir, file)).size, 0);
}

function readBackup(name: string): Backup | null {
	if (!NAME.test(name)) return null;
	const folder = join(backupDirectory(), name);
	try {
		const info = JSON.parse(readFileSync(join(folder, INFO_FILE), 'utf8'));
		return {
			name,
			createdAt: info.createdAt,
			reason: info.reason === 'manual' ? 'manual' : 'automatic',
			notes: info.notes,
			attachments: info.attachments,
			size: folderSize(folder)
		};
	} catch {
		return null; // not finished, or not one of ours
	}
}

/** Finished backups, newest first. */
export function listBackups(): Backup[] {
	const dir = backupDirectory();
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.map(readBackup)
		.filter((b): b is Backup => b !== null)
		.sort((a, b) => b.createdAt - a.createdAt);
}

/** Deletes the oldest backups so `keep` remain, plus any half-written ones left by a crash. */
function prune(keep: number) {
	const dir = backupDirectory();
	for (const name of readdirSync(dir)) {
		if (name.startsWith('.partial-')) rmSync(join(dir, name), { recursive: true, force: true });
	}
	for (const old of listBackups().slice(keep)) rmSync(join(dir, old.name), { recursive: true, force: true });
}

/** Makes a backup now. Throws if one is already being made or it fails. */
export function createBackup(reason: Backup['reason']): Backup {
	if (running) throw new Error('A backup is already being made. Try again in a moment.');
	running = true;
	const dir = backupDirectory();
	let createdAt = Date.now();
	// Two backups in the same second (e.g. a double click) still get their own folders.
	while (existsSync(join(dir, folderName(createdAt)))) createdAt++;
	const name = folderName(createdAt);
	const partial = join(dir, `.partial-${name}`);
	try {
		mkdirSync(partial, { recursive: true });
		const db = getDb();
		db.prepare('VACUUM INTO ?').run(join(partial, 'inkwell.db'));
		linkOrCopy(join(dataDirectory(), 'attachments'), join(partial, 'attachments'));

		const count = (sql: string) => Number((db.prepare(sql).get() as { n: number }).n);
		const info = {
			createdAt,
			reason,
			notes: count('SELECT COUNT(*) AS n FROM notes'),
			attachments: count('SELECT COUNT(*) AS n FROM attachments')
		};
		writeFileSync(join(partial, INFO_FILE), JSON.stringify(info, null, 2));
		renameSync(partial, join(dir, name));
		prune(BACKUP_KEEP);
		lastError = null;
		return readBackup(name)!;
	} catch (err) {
		rmSync(partial, { recursive: true, force: true });
		lastError = { at: Date.now(), message: err instanceof Error ? err.message : String(err) };
		throw err;
	} finally {
		running = false;
	}
}

export function backupStatus(): BackupStatus {
	return {
		everyHours: BACKUP_EVERY,
		keep: BACKUP_KEEP,
		directory: backupDirectory(),
		lastError,
		backups: listBackups()
	};
}

/** A backup as one zip file, to keep a copy somewhere else. Null if there's no such backup. */
export function backupZip(name: string): Buffer | null {
	const backup = readBackup(name);
	if (!backup) return null;
	const folder = join(backupDirectory(), name);
	const entries: ZipEntry[] = filesIn(folder).map((file) => ({
		path: `${name}/${file.split('\\').join('/')}`,
		data: readFileSync(join(folder, file)),
		modified: new Date(backup.createdAt)
	}));
	return createZip(entries);
}

let timer: ReturnType<typeof setInterval> | undefined;

/** Checks every 15 minutes (first a minute after start) and makes a backup when one is due. */
export function startBackupSchedule() {
	if (timer || BACKUP_EVERY <= 0) return;
	const check = () => {
		try {
			const last = listBackups().find((b) => b.reason === 'automatic') ?? null;
			if (backupDue(last?.createdAt ?? null, Date.now(), BACKUP_EVERY)) createBackup('automatic');
		} catch (err) {
			console.error('Automatic backup failed:', err);
		}
	};
	setTimeout(check, FIRST_CHECK_MS).unref();
	timer = setInterval(check, CHECK_EVERY_MS);
	timer.unref();
}
