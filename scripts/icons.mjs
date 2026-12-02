// Regenerates the app icons in static/icons/ from the ink-drop in static/favicon.svg.
//
//   npm run icons
//
// Phones use these when Inkwell is installed to the home screen. Renders with a Chromium-based
// browser (Brave, Chrome, Chromium or Edge); set BROWSER_PATH to choose one.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const OUT = resolve('static/icons');
const PAPER = '#f3f5f2';

// share: how much of the square the drop's height fills. Maskable icons get cropped to a circle
// or squircle by Android, so the drop stays inside the middle 80% "safe zone".
const ICONS = [
	{ file: 'icon-192.png', size: 192, share: 0.7 },
	{ file: 'icon-512.png', size: 512, share: 0.7 },
	{ file: 'maskable-512.png', size: 512, share: 0.52 },
	{ file: 'apple-touch-icon.png', size: 180, share: 0.62 }
];

const BROWSERS = [
	process.env.BROWSER_PATH,
	'/usr/bin/brave-browser',
	'/usr/bin/google-chrome',
	'/usr/bin/chromium',
	'/usr/bin/chromium-browser',
	'/usr/bin/microsoft-edge',
	'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/Applications/Chromium.app/Contents/MacOS/Chromium',
	'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
	'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
].filter(Boolean);

const executablePath = BROWSERS.find((p) => existsSync(p));
if (!executablePath) {
	console.error('No Chromium-based browser found. Install Chrome, Chromium, Brave or Edge, or set BROWSER_PATH.');
	process.exit(1);
}

const drop = readFileSync(resolve('static/favicon.svg'), 'utf8');
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true });
try {
	const page = await browser.newPage();
	for (const { file, size, share } of ICONS) {
		await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
		const px = Math.round(size * share);
		await page.setContent(
			`<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${PAPER}">
				<div style="width:${px}px;height:${px}px">${drop.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
			</body>`
		);
		await page.screenshot({ path: join(OUT, file), omitBackground: false });
		console.log(`  static/icons/${file}`);
	}
} finally {
	await browser.close();
}
