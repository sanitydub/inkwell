import { inject } from 'vitest';

// A tiny browser stand-in for API tests: keeps the session cookie between requests, sends the
// app's own Origin (as the browser does), and uses its own made-up IP address.

// Random, because each test file runs separately and would otherwise reuse the same addresses.
const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 254) + 1).join('.')}`;

export interface Reply<T = any> {
	status: number;
	body: T;
	headers: Headers;
}

export class Client {
	readonly baseUrl = inject('baseUrl');
	readonly ip = randomIp();
	cookie = '';

	constructor(private readonly token?: string) {}

	async request<T = any>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Reply<T>> {
		const headers: Record<string, string> = { 'x-forwarded-for': this.ip, origin: this.baseUrl, ...extra };
		if (this.token) headers.authorization = `Bearer ${this.token}`;
		else if (this.cookie) headers.cookie = this.cookie;
		let payload: BodyInit | undefined;
		if (body instanceof FormData) payload = body;
		else if (body !== undefined) {
			headers['content-type'] = 'application/json';
			payload = JSON.stringify(body);
		}
		const res = await fetch(this.baseUrl + path, { method, headers, body: payload, redirect: 'manual' });
		const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('inkwell_session='));
		if (setCookie) {
			const pair = setCookie.split(';')[0];
			this.cookie = pair.endsWith('=') ? '' : pair;
		}
		const type = res.headers.get('content-type') ?? '';
		const data = type.includes('json') ? await res.json() : type.startsWith('text') ? await res.text() : await res.arrayBuffer();
		return { status: res.status, body: data, headers: res.headers };
	}

	get = <T = any>(path: string) => this.request<T>('GET', path);
	post = <T = any>(path: string, body?: unknown) => this.request<T>('POST', path, body ?? {});
	patch = <T = any>(path: string, body: unknown) => this.request<T>('PATCH', path, body);
	delete = <T = any>(path: string) => this.request<T>('DELETE', path);
}

let nextUser = 1;
export const PASSWORD = 'correct horse battery';

/** A unique username for this test run. */
export const username = (prefix = 'user') => `${prefix}${Date.now().toString(36)}${nextUser++}`;

/** A new account, signed in. The first account on the server becomes its admin. */
export async function signUp(prefix?: string): Promise<Client & { username: string; userId: string }> {
	const client = new Client();
	const name = username(prefix);
	const res = await client.post('/api/auth/register', { username: name, password: PASSWORD });
	if (res.status !== 201) throw new Error(`Sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
	return Object.assign(client, { username: name, userId: res.body.user.id as string });
}
