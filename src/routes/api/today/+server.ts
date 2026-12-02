import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { readJson, requireUser } from '#lib/server/http.ts';
import { openDailyNote } from '#lib/server/daily.ts';

// POST /api/today { date: "2026-12-02" }: the note for that day, created (in the "Daily notes"
// notebook) if there isn't one yet. Returns { note, created }.
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const { date } = await readJson(event.request);
	const result = openDailyNote(user.id, date);
	return json(result, { status: result.created ? 201 : 200 });
};
