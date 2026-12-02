import { api, ApiError, type ImportResult } from './api';
import { snippetFrom } from './snippet';
import { noteToMarkdown, safeFileName } from './note-file';
import { isLinkableTitle, normalizeTitle } from './links';
import { captureToNote, type Captured } from './capture';
import { DEFAULT_SORT, type Backlink, type Note, type Notebook, type NotePatch, type NoteSort, type NoteSummary, type NoteTitle, type TagCount, type View } from './types';

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

const SAVE_DELAY = 600;
const RETRY_DELAY = 5000;
const SEARCH_DELAY = 180;

const VIEW_NAMES: Record<View, string> = { all: 'All notes', pinned: 'Pinned', trash: 'Trash' };

/** All client-side state for the notes screen: filters, the list, the open note, and autosave. */
export class Workspace {
	// What the list shows: a view, optionally narrowed to one notebook or one tag.
	view = $state<View>('all');
	notebookId = $state<string | null>(null);
	tag = $state<string | null>(null);
	query = $state('');
	/** The list order, saved to the account so every device uses it. */
	sort = $state<NoteSort>(DEFAULT_SORT);

	notes = $state<NoteSummary[]>([]);
	loading = $state(true);
	notebooks = $state<Notebook[]>([]);
	tags = $state<TagCount[]>([]);

	/** Every note title outside the trash, newest first: used to resolve and suggest [[links]]. */
	titles = $state<NoteTitle[]>([]);
	/** Normalized title → note id; the most recently edited note wins when titles repeat. */
	titleIndex = $derived.by(() => {
		const index = new Map<string, string>();
		for (const t of this.titles) {
			const key = normalizeTitle(t.title);
			if (key && !index.has(key)) index.set(key, t.id);
		}
		return index;
	});

	/** Offered after a rename when other notes still link to the old title. */
	renameOffer = $state<{ noteId: string; from: string; to: string; count: number } | null>(null);

	current = $state<Note | null>(null);
	/** Notes that link to the open note. */
	backlinks = $state<Backlink[]>([]);
	saveState = $state<SaveState>('idle');
	message = $state<string | null>(null);
	/** Whether the History panel is open for the open note. */
	historyOpen = $state(false);
	/** Set when a note was just created, so the editor can put the cursor in its title. */
	freshNoteId = $state<string | null>(null);

	#dirty = false;
	#saveTimer: ReturnType<typeof setTimeout> | undefined;
	#searchTimer: ReturnType<typeof setTimeout> | undefined;
	#saveQueue: Promise<void> = Promise.resolve();
	#listSeq = 0;
	/** The open note's title as last saved, to notice renames (which change titles and backlinks). */
	#savedTitle = '';
	/** The title when the title field got focus, to spot a rename once it loses focus. */
	#titleBeforeEdit: { id: string; title: string } | null = null;
	/**
	 * Per note, the last title other notes could link to, kept while a note has a title that can't be
	 * linked to (e.g. it contains "|"), so renaming it again still offers to move those links.
	 */
	#linkableTitleBefore = new Map<string, string>();

	get hasUnsavedChanges() {
		return this.#dirty;
	}

	/** Name of what the list is showing, e.g. "All notes", a notebook's name, or "#recipes". */
	get heading(): string {
		if (this.notebookId) return this.notebooks.find((n) => n.id === this.notebookId)?.name ?? 'Notebook';
		if (this.tag) return `#${this.tag}`;
		return VIEW_NAMES[this.view];
	}

	notebookName(id: string | null): string | null {
		return (id && this.notebooks.find((n) => n.id === id)?.name) || null;
	}

	// ---- Loading ------------------------------------------------------------

	async refresh() {
		const seq = ++this.#listSeq;
		try {
			const { notes } = await api.listNotes({
				view: this.view,
				q: this.query.trim(),
				notebook: this.notebookId,
				tag: this.tag,
				sort: this.sort
			});
			if (seq === this.#listSeq) this.notes = notes;
		} catch (err) {
			if (seq === this.#listSeq) this.#fail(err);
		} finally {
			if (seq === this.#listSeq) this.loading = false;
		}
	}

	/** Reloads the sidebar's notebooks and tags (and their counts). */
	async refreshSidebar() {
		try {
			const [{ notebooks }, { tags }] = await Promise.all([api.listNotebooks(), api.listTags()]);
			this.notebooks = notebooks;
			this.tags = tags;
		} catch (err) {
			this.#fail(err);
		}
	}

	async refreshTitles() {
		try {
			this.titles = (await api.listTitles()).notes;
		} catch (err) {
			this.#fail(err);
		}
	}

	async #loadBacklinks() {
		const id = this.current?.id;
		if (!id) return;
		try {
			const { backlinks } = await api.listBacklinks(id);
			if (this.current?.id === id) this.backlinks = backlinks;
		} catch {
			// Not worth interrupting anyone over; the list just stays as it was.
		}
	}

	#opened(note: Note) {
		this.current = note;
		this.saveState = 'idle';
		this.backlinks = [];
		this.historyOpen = false;
		this.#savedTitle = note.title;
		this.#loadBacklinks();
	}

	async #show(view: View, notebookId: string | null, tag: string | null) {
		if (view === this.view && notebookId === this.notebookId && tag === this.tag) return;
		this.view = view;
		this.notebookId = notebookId;
		this.tag = tag;
		this.notes = [];
		this.loading = true;
		await this.refresh();
	}

	setView(view: View) {
		return this.#show(view, null, null);
	}

	showNotebook(id: string) {
		return this.#show('all', id, null);
	}

	showTag(tag: string) {
		return this.#show('all', null, tag);
	}

	setQuery(query: string) {
		this.query = query;
		clearTimeout(this.#searchTimer);
		this.#searchTimer = setTimeout(() => this.refresh(), SEARCH_DELAY);
	}

	// ---- Notes --------------------------------------------------------------

	async open(id: string) {
		if (this.current?.id === id) return;
		await this.flush();
		try {
			this.#opened(await api.getNote(id));
		} catch (err) {
			this.#fail(err);
		}
	}

	async close() {
		await this.flush();
		this.current = null;
	}

	/** Opens the note a [[link]] points to, or creates it if no note has that title yet. */
	async openByTitle(title: string) {
		const id = this.titleIndex.get(normalizeTitle(title));
		if (id) return this.open(id);
		await this.create({ title: title.trim() });
	}

	/**
	 * Creates a note in whatever notebook or tag is being viewed, so it shows up in the list.
	 * With a title (from following a [[link]]), the cursor goes to the body instead of the title.
	 */
	async create(options: { title?: string } = {}) {
		await this.flush();
		this.query = '';
		if (this.view !== 'all') this.view = 'all';
		try {
			const note = await api.createNote({
				title: options.title,
				notebookId: this.notebookId,
				content: this.tag ? `#${this.tag} ` : ''
			});
			this.#opened(note);
			if (!options.title) this.freshNoteId = note.id;
			await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles()]);
		} catch (err) {
			this.#fail(err);
		}
	}

	/**
	 * Saves something shared from another app as a new note and opens it. Files are uploaded first
	 * and added at the end. Returns false (with the error shown) if it couldn't be saved.
	 */
	async saveCapture(capture: Captured, notebookId: string | null): Promise<boolean> {
		await this.flush();
		try {
			const uploaded = capture.files.length ? await api.uploadAttachments(capture.files) : [];
			const fields = captureToNote(capture, uploaded.map((a) => a.markdown));
			const note = await api.createNote({ ...fields, notebookId });
			this.query = '';
			await this.#show('all', notebookId, null);
			this.#opened(note);
			this.message = 'Saved as a new note.';
			await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles()]);
			return true;
		} catch (err) {
			this.#fail(err);
			return false;
		}
	}

	/** Opens today's daily note (by this device's clock), creating it the first time. */
	async openToday() {
		await this.flush();
		this.query = '';
		if (this.view !== 'all') this.view = 'all';
		try {
			const { note, created } = await api.openToday(localDate());
			this.#opened(note);
			if (created) {
				this.freshNoteId = null;
				await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles()]);
			}
		} catch (err) {
			this.#fail(err);
		}
	}

	/** Records a local edit and schedules an autosave. */
	edit(fields: { title?: string; content?: string }) {
		const note = this.current;
		if (!note || note.trashed) return;
		Object.assign(note, fields);

		const summary = this.notes.find((n) => n.id === note.id);
		if (summary) {
			if (fields.title !== undefined) summary.title = fields.title;
			if (fields.content !== undefined) summary.snippet = snippetFrom(fields.content);
		}

		this.#dirty = true;
		this.saveState = 'pending';
		clearTimeout(this.#saveTimer);
		this.#saveTimer = setTimeout(() => this.flush(), SAVE_DELAY);
	}

	// ---- Renames ------------------------------------------------------------
	// The title autosaves as you type, so a rename is judged from focus to blur of the title field,
	// not per save; otherwise half-typed titles would trigger offers.

	beginTitleEdit() {
		const note = this.current;
		if (note) this.#titleBeforeEdit = { id: note.id, title: this.#linkableTitleBefore.get(note.id) ?? this.#savedTitle };
	}

	async endTitleEdit() {
		const before = this.#titleBeforeEdit;
		const note = this.current;
		this.#titleBeforeEdit = null;
		if (!before || !note || note.id !== before.id) return;
		const to = note.title.trim();
		if (normalizeTitle(before.title) === normalizeTitle(to) || !normalizeTitle(before.title)) {
			this.#linkableTitleBefore.delete(before.id);
			return;
		}
		if (!isLinkableTitle(to)) {
			this.#linkableTitleBefore.set(before.id, before.title);
			return;
		}
		this.#linkableTitleBefore.delete(before.id);
		await this.flush();
		try {
			const { notes } = await api.relinkCandidates(before.id, before.title);
			if (notes.length) this.renameOffer = { noteId: before.id, from: before.title.trim(), to, count: notes.length };
		} catch {
			// Only an offer; nothing to report if it can't be made.
		}
	}

	dismissRenameOffer() {
		this.renameOffer = null;
	}

	async acceptRenameOffer() {
		const offer = this.renameOffer;
		if (!offer) return;
		this.renameOffer = null;
		await this.flush();
		try {
			const { updated } = await api.relink(offer.noteId, offer.from);
			// If the open note was one of them, show its updated text (the editor applies the change).
			const open = this.current;
			if (open && updated.some((n) => n.id === open.id)) {
				if (this.#dirty) await this.flush();
				const fresh = await api.getNote(open.id);
				if (this.current?.id === open.id) Object.assign(this.current, { content: fresh.content, updatedAt: fresh.updatedAt });
			}
			await Promise.all([this.refresh(), this.refreshTitles()]);
			this.#loadBacklinks();
			this.message = `Updated links in ${plural(updated.length, 'note')}.`;
		} catch (err) {
			this.#fail(err);
		}
	}

	/** Saves any pending edits now. Saves run one at a time, in order. */
	flush(): Promise<void> {
		clearTimeout(this.#saveTimer);
		this.#saveQueue = this.#saveQueue.then(() => this.#save());
		return this.#saveQueue;
	}

	/** Called when the tab is closing: hand the last edits to the browser to deliver. */
	saveOnExit() {
		const note = this.current;
		if (!this.#dirty || !note) return;
		api.saveOnExit(note.id, { title: note.title, content: note.content });
		this.#dirty = false;
	}

	async #save() {
		const note = this.current;
		if (!this.#dirty || !note) return;
		this.#dirty = false;
		this.saveState = 'saving';
		try {
			const saved = await api.updateNote(note.id, { title: note.title, content: note.content });
			if (saved.title !== this.#savedTitle && this.current?.id === note.id) {
				this.#savedTitle = saved.title;
				this.refreshTitles();
				this.#loadBacklinks();
			}
			const tagsChanged = saved.tags.join('\n') !== note.tags.join('\n');
			note.updatedAt = saved.updatedAt;
			note.tags = saved.tags;
			const summary = this.notes.find((n) => n.id === note.id);
			if (summary) summary.updatedAt = saved.updatedAt;
			if (!this.#dirty) this.saveState = 'saved';
			if (tagsChanged) this.refreshSidebar();
		} catch (err) {
			if (err instanceof ApiError && err.status === 404) {
				this.message = 'This note was deleted somewhere else, so your latest edits weren’t saved.';
				this.saveState = 'error';
				return;
			}
			if (err instanceof ApiError && err.status === 401) return this.#fail(err);
			// Keep the edits and try again shortly.
			this.#dirty = true;
			this.saveState = 'error';
			clearTimeout(this.#saveTimer);
			this.#saveTimer = setTimeout(() => this.flush(), RETRY_DELAY);
		}
	}

	async #patch(patch: NotePatch) {
		const note = this.current;
		if (!note) return null;
		await this.flush();
		try {
			const saved = await api.updateNote(note.id, patch);
			if (this.current?.id === note.id) {
				Object.assign(this.current, {
					pinned: saved.pinned,
					trashed: saved.trashed,
					notebookId: saved.notebookId
				});
			}
			await Promise.all([this.refresh(), this.refreshSidebar(), 'trashed' in patch && this.refreshTitles()]);
			return saved;
		} catch (err) {
			this.#fail(err);
			return null;
		}
	}

	/** Puts an earlier version of the open note back. Returns true if it worked. */
	async restoreVersion(versionId: string): Promise<boolean> {
		const note = this.current;
		if (!note) return false;
		await this.flush();
		try {
			const { note: saved } = await api.restoreVersion(note.id, versionId);
			if (this.current?.id !== note.id) return true;
			// The editor notices the outside change and shows the restored text.
			Object.assign(this.current, { title: saved.title, content: saved.content, tags: saved.tags, updatedAt: saved.updatedAt });
			this.#savedTitle = saved.title;
			this.saveState = 'saved';
			await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles(), this.#loadBacklinks()]);
			this.message = 'Restored. The text it replaced is kept in History.';
			return true;
		} catch (err) {
			this.#fail(err);
			return false;
		}
	}

	/** Changes the list order and saves it to the account. */
	async setSort(sort: NoteSort) {
		if (sort.by === this.sort.by && sort.order === this.sort.order) return;
		const before = this.sort;
		this.sort = sort;
		this.refresh();
		try {
			await api.setNoteSort(sort);
		} catch (err) {
			this.sort = before;
			this.refresh();
			this.#fail(err);
		}
	}

	/** Saves pending edits, then opens the History panel. */
	async openHistory() {
		if (!this.current || this.current.trashed) return;
		await this.flush();
		this.historyOpen = true;
	}

	/** Downloads the open note as a .md file. */
	downloadCurrent() {
		const note = this.current;
		if (!note) return;
		const file = new Blob([noteToMarkdown(note)], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(file);
		const a = Object.assign(document.createElement('a'), { href: url, download: `${safeFileName(note.title)}.md` });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	/** Downloads everything as a zip. The server sends it as an attachment, so the page stays put. */
	async exportAll() {
		await this.flush();
		location.href = '/api/export';
	}

	/** Asks for files to import (Markdown, Word or zip) and imports them. */
	chooseImportFiles() {
		if (this.importing) return;
		const input = Object.assign(document.createElement('input'), {
			type: 'file',
			multiple: true,
			accept:
				'.md,.markdown,.txt,.docx,.zip,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/zip'
		});
		input.addEventListener('change', () => {
			const files = [...(input.files ?? [])];
			if (files.length) this.importFiles(files);
		});
		input.click();
	}

	togglePin() {
		return this.#patch({ pinned: !this.current?.pinned });
	}

	moveToNotebook(notebookId: string | null) {
		return this.#patch({ notebookId });
	}

	async moveToTrash() {
		if (await this.#patch({ trashed: true })) this.current = null;
	}

	restore() {
		return this.#patch({ trashed: false });
	}

	async deleteForever() {
		const note = this.current;
		if (!note) return;
		try {
			await api.deleteNote(note.id);
			this.current = null;
			await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles()]);
		} catch (err) {
			this.#fail(err);
		}
	}

	async emptyTrash() {
		try {
			await api.emptyTrash();
			if (this.current?.trashed) this.current = null;
			await this.refresh();
		} catch (err) {
			this.#fail(err);
		}
	}

	// ---- Attachments --------------------------------------------------------

	/** Uploads files pasted or dropped into the editor. Shows the error and returns [] if it fails. */
	async uploadAttachments(files: File[]) {
		try {
			return await api.uploadAttachments(files);
		} catch (err) {
			this.#fail(err);
			return [];
		}
	}

	// ---- Import -------------------------------------------------------------

	importing = $state(false);

	async importFiles(files: File[]) {
		if (!files.length || this.importing) return;
		await this.flush();
		this.importing = true;
		this.message = `Importing ${files.length === 1 ? files[0].name : `${files.length} files`}…`;
		try {
			const result = await api.importFiles(files);
			await Promise.all([this.refresh(), this.refreshSidebar(), this.refreshTitles()]);
			this.message = describeImport(result);
		} catch (err) {
			this.#fail(err);
		} finally {
			this.importing = false;
		}
	}

	// ---- Notebooks ----------------------------------------------------------

	/** Creates a notebook and shows it. Returns false (with a message shown) if it failed. */
	async createNotebook(name: string): Promise<boolean> {
		try {
			const notebook = await api.createNotebook(name);
			await this.refreshSidebar();
			await this.showNotebook(notebook.id);
			return true;
		} catch (err) {
			this.#fail(err);
			return false;
		}
	}

	async renameNotebook(id: string, name: string): Promise<boolean> {
		try {
			await api.renameNotebook(id, name);
			await this.refreshSidebar();
			return true;
		} catch (err) {
			this.#fail(err);
			return false;
		}
	}

	/** Deletes the notebook; its notes stay in All notes. */
	async deleteNotebook(id: string) {
		try {
			await api.deleteNotebook(id);
			if (this.current?.notebookId === id) this.current.notebookId = null;
			if (this.notebookId === id) await this.setView('all');
			await this.refreshSidebar();
		} catch (err) {
			this.#fail(err);
		}
	}

	#fail(err: unknown) {
		if (err instanceof ApiError && err.status === 401) {
			location.href = '/login';
			return;
		}
		this.message = err instanceof Error ? err.message : String(err);
	}
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function describeImport({ imported, notebooksCreated, attachments, skipped }: ImportResult): string {
	if (!imported) {
		return skipped.length
			? `Nothing imported. Inkwell couldn’t use any of the ${plural(skipped.length, 'file')}: it imports Markdown (.md), text (.txt) and Word (.docx) files.`
			: 'Nothing imported. No Markdown, text or Word files were found.';
	}
	let text = `Imported ${plural(imported, 'note')}`;
	if (notebooksCreated.length) text += ` into ${plural(notebooksCreated.length, 'new notebook')}`;
	if (attachments) text += ` with ${plural(attachments, 'attachment')}`;
	text += '.';
	if (skipped.length) text += ` Skipped ${plural(skipped.length, 'file')} Inkwell can’t import.`;
	return text;
}

/** Today's date on this device, like 2026-12-02: the title of today's daily note. */
export function localDate(now = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
