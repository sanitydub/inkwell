<script lang="ts">
	import { onMount } from 'svelte';
	import { Link, Paperclip } from '@lucide/svelte';
	import type { Workspace } from '#lib/workspace.svelte.ts';
	import { captureToNote, type Captured } from '#lib/capture.ts';

	interface Props {
		ws: Workspace;
		capture: Captured;
		onclose: () => void;
	}

	let { ws, capture, onclose }: Props = $props();

	// svelte-ignore state_referenced_locally (the suggested title is only needed once)
	let title = $state(captureToNote(capture).title);
	let notebookId = $state('');
	let saving = $state(false);
	let dialog = $state<HTMLDialogElement>();

	onMount(() => dialog?.showModal());

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (saving) return;
		saving = true;
		const ok = await ws.saveCapture({ ...capture, title: title.trim() }, notebookId || null);
		saving = false;
		if (ok) dialog?.close();
	}

	function size(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}
</script>

<dialog bind:this={dialog} class="capture" aria-labelledby="capture-heading" {onclose}>
	<form onsubmit={save}>
		<h2 id="capture-heading">Save to Inkwell</h2>

		<label class="field">
			<span>Title</span>
			<input bind:value={title} maxlength="300" placeholder="Untitled" autocomplete="off" />
		</label>

		{#if capture.text || capture.url || capture.files.length}
			<div class="preview" aria-label="What will be saved">
				{#if capture.text}<p class="text">{capture.text}</p>{/if}
				{#if capture.url}
					<p class="item"><Link size={14} aria-hidden="true" /><span>{capture.url}</span></p>
				{/if}
				{#each capture.files as file, i (i)}
					<p class="item">
						<Paperclip size={14} aria-hidden="true" /><span>{file.name}</span><small>{size(file.size)}</small>
					</p>
				{/each}
			</div>
		{/if}

		{#if ws.notebooks.length}
			<label class="field">
				<span>Notebook</span>
				<select bind:value={notebookId}>
					<option value="">No notebook</option>
					{#each ws.notebooks as nb (nb.id)}
						<option value={nb.id}>{nb.name}</option>
					{/each}
				</select>
			</label>
		{/if}

		<div class="actions">
			<button type="button" class="btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="submit" class="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save note'}</button>
		</div>
	</form>
</dialog>

<style>
	.capture {
		width: min(30rem, calc(100vw - 2rem));
		margin: 12vh auto auto;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 20px 60px rgb(0 0 0 / 0.25);
	}
	.capture::backdrop {
		background: rgb(0 0 0 / 0.3);
	}
	form {
		display: grid;
		gap: 0.9rem;
		padding: 1.1rem 1.2rem 1.2rem;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.field input,
	.field select {
		height: 2.25rem;
		padding: 0 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--paper);
		color: var(--ink);
		font-size: 0.95rem;
	}
	.preview {
		display: grid;
		gap: 0.35rem;
		max-height: 12rem;
		overflow-y: auto;
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius);
		background: var(--panel);
		font-size: 0.85rem;
	}
	.preview p {
		margin: 0;
	}
	.text {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		color: var(--muted);
	}
	.item :global(svg) {
		flex: none;
	}
	.item span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.item small {
		flex: none;
		color: var(--faint);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
