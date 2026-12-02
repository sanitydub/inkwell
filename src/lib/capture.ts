// Quick capture: things shared into Inkwell from other apps become a new note.
//
// Two ways in:
// - The phone's Share menu (Android, once Inkwell is installed). The manifest's share_target
//   sends a form POST to /share; the service worker keeps it in SHARE_CACHE and opens /?share.
// - The "Save to Inkwell" browser button (a bookmarklet), which opens /?share&title=…&url=….
// Either way the app asks before saving, so a link from some other site can't add notes unseen.

export interface Captured {
	title: string;
	text: string;
	url: string;
	files: File[];
}

/** Cache and key the service worker keeps a share in until the app picks it up. */
export const SHARE_CACHE = 'inkwell-share';
export const SHARE_KEY = '/share-data';

const URL_ONLY = /^https?:\/\/\S+$/i;

/** Tidies what another app sent: many put the link in `text` rather than `url`. */
export function normalizeCapture(input: Partial<Captured>): Captured {
	let title = (input.title ?? '').trim();
	let text = (input.text ?? '').trim();
	let url = (input.url ?? '').trim();
	if (!url && URL_ONLY.test(text)) {
		url = text;
		text = '';
	} else if (!url) {
		// "Some headline https://example.com/story": the link at the end.
		const match = /\s(https?:\/\/\S+)$/i.exec(text);
		if (match) {
			url = match[1];
			text = text.slice(0, match.index).trim();
		}
	}
	if (text === title || text === url) text = '';
	if (url && !/^https?:\/\//i.test(url)) url = '';
	return { title, text, url, files: input.files ?? [] };
}

export function isEmpty(c: Captured) {
	return !c.title && !c.text && !c.url && !c.files.length;
}

/**
 * The note for a capture. `attachments` is the Markdown for each uploaded file.
 * Without a title, a link's site name or the text's first line is used.
 */
export function captureToNote(c: Captured, attachments: string[] = []): { title: string; content: string } {
	let title = c.title;
	if (!title && c.text) title = c.text.split('\n')[0].slice(0, 80).trim();
	if (!title && c.url) title = hostOf(c.url);

	const parts: string[] = [];
	if (c.text) parts.push(c.text);
	if (c.url) parts.push(c.title ? `[${escapeLinkText(c.title)}](${c.url.replace(/\(/g, '%28').replace(/\)/g, '%29')})` : `<${c.url}>`);
	if (attachments.length) parts.push(attachments.join('\n'));
	return { title, content: parts.join('\n\n') };
}

/** Reads a capture from the address (the browser button): ?share&title=…&text=…&url=…. */
export function captureFromParams(params: URLSearchParams): Captured | null {
	if (!params.has('share')) return null;
	const c = normalizeCapture({
		title: params.get('title') ?? '',
		text: params.get('text') ?? '',
		url: params.get('url') ?? ''
	});
	return isEmpty(c) ? null : c;
}

/** Takes a share the service worker kept (from the phone's Share menu), removing it. */
export async function takeSharedFromDevice(): Promise<Captured | null> {
	if (typeof caches === 'undefined') return null; // only on HTTPS or localhost
	try {
		const cache = await caches.open(SHARE_CACHE);
		const res = await cache.match(SHARE_KEY);
		if (!res) return null;
		await cache.delete(SHARE_KEY);
		const form = await res.formData();
		const c = normalizeCapture({
			title: String(form.get('title') ?? ''),
			text: String(form.get('text') ?? ''),
			url: String(form.get('url') ?? ''),
			files: form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
		});
		return isEmpty(c) ? null : c;
	} catch {
		return null;
	}
}

/** The browser button's code: opens Inkwell with the page's title, address and any selected text. */
export function bookmarklet(origin: string): string {
	const code =
		`(()=>{const s=String(getSelection()).trim(),p=new URLSearchParams({share:'',title:document.title,url:location.href});` +
		`if(s)p.set('text',s);window.open(${JSON.stringify(origin + '/?')}+p,'_blank')})()`;
	return `javascript:${encodeURI(code)}`;
}

function hostOf(url: string) {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return '';
	}
}

function escapeLinkText(text: string) {
	return text.replace(/[[\]\\]/g, (ch) => `\\${ch}`);
}
