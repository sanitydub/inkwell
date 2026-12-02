import { error } from '@sveltejs/kit';
import { getDb } from './db';
import { findOrCreateNotebook } from './notebooks';
import { createNote, getNote } from './notes';
import type { Note } from '#lib/types.ts';

// Daily notes: one note per day, titled with the date (2026-12-02, the form Obsidian and most
// Markdown tools use, which also sorts by date). They're kept in a "Daily notes" notebook, made
// the first time. The date comes from the browser, since only it knows the person's time zone.

export const DAILY_NOTEBOOK = 'Daily notes';
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRealDate(date: string) {
	const m = DATE.exec(date);
	if (!m) return false;
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
	return d.toISOString().slice(0, 10) === date;
}

/** The note titled with this date (outside the trash), created if there isn't one. */
export function openDailyNote(userId: string, date: unknown): { note: Note; created: boolean } {
	if (typeof date !== 'string' || !isRealDate(date)) error(400, '"date" must be a date like 2026-12-02.');

	// No awaits from here on, so two quick requests can't both create the note.
	const existing = getDb()
		.prepare(
			'SELECT id FROM notes WHERE user_id = ? AND title = ? AND trashed_at IS NULL ORDER BY created_at LIMIT 1'
		)
		.get(userId, date) as { id: string } | undefined;
	if (existing) return { note: getNote(userId, existing.id)!, created: false };

	const notebook = findOrCreateNotebook(userId, DAILY_NOTEBOOK);
	return { note: createNote(userId, { title: date, notebookId: notebook.id }), created: true };
}
