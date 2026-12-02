import { json } from '@sveltejs/kit';
import { INKWELL_VERSION } from '$app/env/private';

// For uptime checks and the Docker health check; also says which release is running.
export const GET = () => json({ ok: true, version: INKWELL_VERSION });
