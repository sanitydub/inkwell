import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getPreferences } from '#lib/server/preferences.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	// Keep what was asked for (?new, ?share&url=…) so it still happens after signing in.
	if (!locals.user) redirect(303, url.search ? `/login?${new URLSearchParams({ next: `/${url.search}` })}` : '/login');
	return { user: locals.user, preferences: getPreferences(locals.user.id) };
};
