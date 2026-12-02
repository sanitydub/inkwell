import { describe, expect, it } from 'vitest';
import { bookmarklet, captureFromParams, captureToNote, normalizeCapture } from '../../src/lib/capture';

// Quick capture: turning what other apps share into a note.

describe('quick capture', () => {
	it('finds the link when an app puts it in the text', () => {
		expect(normalizeCapture({ title: 'A story', text: 'https://example.com/a' })).toMatchObject({
			title: 'A story',
			text: '',
			url: 'https://example.com/a'
		});
		expect(normalizeCapture({ text: 'Worth reading https://example.com/a' })).toMatchObject({
			text: 'Worth reading',
			url: 'https://example.com/a'
		});
	});

	it('drops text that only repeats the title, and links that aren’t web addresses', () => {
		expect(normalizeCapture({ title: 'Same', text: 'Same', url: 'javascript:alert(1)' })).toMatchObject({
			title: 'Same',
			text: '',
			url: ''
		});
	});

	it('writes a titled link, the text, and the attachments', () => {
		const note = captureToNote(
			normalizeCapture({ title: 'Soup [easy]', text: 'For Sunday', url: 'https://example.com/soup_(recipe)' }),
			['![photo.jpg](/api/attachments/1/photo.jpg)']
		);
		expect(note.title).toBe('Soup [easy]');
		expect(note.content).toBe(
			'For Sunday\n\n[Soup \\[easy\\]](https://example.com/soup_%28recipe%29)\n\n![photo.jpg](/api/attachments/1/photo.jpg)'
		);
	});

	it('makes up a title from the text or the site', () => {
		expect(captureToNote(normalizeCapture({ text: 'Call the plumber\nabout the sink' })).title).toBe('Call the plumber');
		expect(captureToNote(normalizeCapture({ url: 'https://www.example.com/x' }))).toEqual({
			title: 'example.com',
			content: '<https://www.example.com/x>'
		});
	});

	it('reads the browser button’s address, and ignores ordinary ones', () => {
		expect(captureFromParams(new URLSearchParams('share&title=Hi&url=https%3A%2F%2Fexample.com'))).toMatchObject({
			title: 'Hi',
			url: 'https://example.com'
		});
		expect(captureFromParams(new URLSearchParams('note=abc'))).toBeNull();
		expect(captureFromParams(new URLSearchParams('share'))).toBeNull();
	});

	it('builds a browser button that opens this server', () => {
		const code = decodeURI(bookmarklet('https://notes.example.com'));
		expect(code.startsWith('javascript:')).toBe(true);
		expect(code).toContain('"https://notes.example.com/?"');
		expect(() => new Function(code.slice('javascript:'.length))).not.toThrow();
	});
});
