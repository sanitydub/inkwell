import { describe, expect, it } from 'vitest';
import { extractTags, normalizeTag } from '../../src/lib/tags';
import { extractLinks, linksAsText } from '../../src/lib/links';
import { fuzzyMatch } from '../../src/lib/fuzzy';
import { diffLines } from '../../src/lib/diff';
import { AttemptLimiter } from '../../src/lib/server/rate-limit';
import { backupDue } from '../../src/lib/server/backup-due';
import { localDate } from '../../src/lib/workspace.svelte';

// The small text tools behind tags, links, the quick switcher and the history compare view.

describe('tags', () => {
	it('finds #tags, lowercased, nested ones included', () => {
		expect(extractTags('Plan #Work and #project/inkwell').sort()).toEqual(['project/inkwell', 'work']);
	});

	it('ignores headings, numbers, web addresses and code', () => {
		const text = '# Heading\nIssue #42 at example.com/#top\n`#inline`\n```\n#fenced\n```';
		expect(extractTags(text)).toEqual([]);
	});

	it('tidies tags typed in a filter', () => {
		expect(normalizeTag('#Project//Inkwell/')).toBe('project/inkwell');
		expect(normalizeTag('2024')).toBeNull();
	});
});

describe('wiki-links', () => {
	it('finds linked titles, ignoring case, headings and display text', () => {
		expect(extractLinks('See [[Inkwell]], [[inkwell#Setup]] and [[Other Note|this]]')).toEqual(['inkwell', 'other note']);
	});

	it('shows links as their display text in previews', () => {
		expect(linksAsText('Read [[Guide|the guide]] and [[FAQ]]')).toBe('Read the guide and FAQ');
	});
});

describe('quick switcher matching', () => {
	it('matches letters in order and ranks word starts higher', () => {
		expect(fuzzyMatch('sl', 'Shopping list')).not.toBeNull();
		expect(fuzzyMatch('ls', 'Shopping')).toBeNull();
		const start = fuzzyMatch('mt', 'Meeting tomorrow')!;
		const middle = fuzzyMatch('mt', 'Summit')!;
		expect(start.score).toBeGreaterThan(middle.score);
	});
});

describe('history compare', () => {
	it('marks added and removed lines', () => {
		const diff = diffLines('one\ntwo\nthree', 'one\n2\nthree');
		expect(diff).toEqual([
			{ type: 'same', text: 'one' },
			{ type: 'del', text: 'two' },
			{ type: 'add', text: '2' },
			{ type: 'same', text: 'three' }
		]);
	});
});

describe('sign-in attempt limiter', () => {
	it('blocks after the limit and lets through again once the window passes', () => {
		const limiter = new AttemptLimiter(3, 1000);
		for (let i = 0; i < 3; i++) limiter.record('x', 0);
		expect(limiter.retryAfter('x', 10)).toBe(990);
		expect(limiter.retryAfter('y', 10)).toBe(0);
		expect(limiter.retryAfter('x', 1000)).toBe(0);
	});
});

describe('backup schedule', () => {
	const HOUR = 3_600_000;
	it('is due when there has never been a backup, or the last is old enough', () => {
		expect(backupDue(null, 0, 24)).toBe(true);
		expect(backupDue(0, 23 * HOUR, 24)).toBe(false);
		expect(backupDue(0, 24 * HOUR, 24)).toBe(true);
	});
	it('is never due when backups are off', () => {
		expect(backupDue(null, 0, 0)).toBe(false);
	});
});

describe('today’s date', () => {
	it('uses the device’s own calendar date, padded', () => {
		expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
		expect(localDate(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
	});
});
