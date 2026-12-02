import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { registrationOpen, userCount } from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.user) redirect(303, next);
	return { registrationOpen: registrationOpen(), firstRun: userCount() === 0, next };
};

/** Where to go after signing in: only a page of this app, never another site. */
function safeNext(next: string | null): string {
	return next && /^\/(?![/\\])/.test(next) ? next : '/';
}
