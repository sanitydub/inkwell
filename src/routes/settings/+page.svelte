<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { ChevronLeft, DatabaseBackup, KeyRound, Share2, Monitor, Moon, Palette, Paperclip, Sun, User, Users } from '@lucide/svelte';
	import { api, ApiError } from '#lib/api.ts';
	import { preferences, type Theme } from '#lib/preferences.svelte.ts';
	import { bookmarklet } from '#lib/capture.ts';
	import type { ApiToken, AttachmentUsage, BackupStatus, ManagedUser, TokenScope } from '#lib/types.ts';

	let { data } = $props();
	const me = $derived(data.user);

	// ---- Categories ---------------------------------------------------------------
	// One category shows at a time. The open one is kept in the address (#appearance), so links,
	// reloads and the back button land on it.

	type Category = 'account' | 'appearance' | 'capture' | 'attachments' | 'tokens' | 'people' | 'backups';
	const personal = [
		{ id: 'account', label: 'Account', icon: User },
		{ id: 'appearance', label: 'Appearance', icon: Palette },
		{ id: 'capture', label: 'Quick capture', icon: Share2 },
		{ id: 'attachments', label: 'Attachments', icon: Paperclip },
		{ id: 'tokens', label: 'API tokens', icon: KeyRound }
	] as const;
	const server = [
		{ id: 'people', label: 'People', icon: Users },
		{ id: 'backups', label: 'Backups', icon: DatabaseBackup }
	] as const;
	const categories = $derived<readonly { id: Category }[]>(me.isAdmin ? [...personal, ...server] : personal);

	let active = $state<Category>('account');
	const capturePath = $derived(bookmarklet(page.url.origin));
	function readHash() {
		const id = location.hash.slice(1);
		active = categories.some((c) => c.id === id) ? (id as Category) : 'account';
	}

	// On phones the menu is a sideways-scrolling row of tabs; keep the open one in view.
	let menu = $state<HTMLElement>();
	$effect(() => {
		menu
			?.querySelector(`a[href="#${active}"]`)
			?.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' });
	});

	// ---- Appearance ---------------------------------------------------------------

	const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
		{ value: 'system', label: 'Match system', icon: Monitor },
		{ value: 'light', label: 'Light', icon: Sun },
		{ value: 'dark', label: 'Dark', icon: Moon }
	];

	type Status = { ok: boolean; text: string } | null;

	const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

	function failure(err: unknown): Status {
		if (err instanceof ApiError && err.status === 401) location.href = '/login';
		return { ok: false, text: err instanceof Error ? err.message : String(err) };
	}

	// ---- Password -----------------------------------------------------------------

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let changingPassword = $state(false);
	let passwordStatus = $state<Status>(null);

	async function changePassword(e: SubmitEvent) {
		e.preventDefault();
		passwordStatus = null;
		if (newPassword !== confirmPassword) {
			passwordStatus = { ok: false, text: 'The new passwords don’t match. Type the same password twice.' };
			return;
		}
		changingPassword = true;
		try {
			const { otherSessionsSignedOut: n } = await api.changePassword(currentPassword, newPassword);
			currentPassword = newPassword = confirmPassword = '';
			otherSessions = 0;
			passwordStatus = {
				ok: true,
				text: n ? `Password changed. Signed out ${plural(n, 'other device')}.` : 'Password changed.'
			};
		} catch (err) {
			passwordStatus = failure(err);
		} finally {
			changingPassword = false;
		}
	}

	// ---- Devices ------------------------------------------------------------------

	let otherSessions = $state<number | null>(null);
	let devicesStatus = $state<Status>(null);

	async function signOutOthers() {
		devicesStatus = null;
		try {
			const { signedOut } = await api.signOutOtherSessions();
			otherSessions = 0;
			devicesStatus = { ok: true, text: `Signed out ${plural(signedOut, 'other device')}.` };
		} catch (err) {
			devicesStatus = failure(err);
		}
	}

	// ---- Attachments ------------------------------------------------------------

	let attachments = $state<AttachmentUsage[] | null>(null);
	let attachmentsStatus = $state<Status>(null);
	const unused = $derived((attachments ?? []).filter((a) => !a.usedBy.length));
	const totalBytes = $derived((attachments ?? []).reduce((sum, a) => sum + a.size, 0));

	function formatBytes(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}

	async function loadAttachments() {
		try {
			attachments = (await api.listAttachments()).attachments;
		} catch (err) {
			attachmentsStatus = failure(err);
		}
	}

	async function deleteOneAttachment(a: AttachmentUsage) {
		const warning = a.usedBy.length
			? ` It’s used in ${plural(a.usedBy.length, 'note')}, which will show a broken link.`
			: '';
		if (!confirm(`Delete “${a.name}”?${warning} This can’t be undone.`)) return;
		attachmentsStatus = null;
		try {
			await api.deleteAttachment(a.id);
			attachments = (attachments ?? []).filter((x) => x.id !== a.id);
			attachmentsStatus = { ok: true, text: `Deleted “${a.name}”.` };
		} catch (err) {
			attachmentsStatus = failure(err);
		}
	}

	async function deleteUnused() {
		if (!confirm(`Delete ${plural(unused.length, 'unused attachment')}? No note links to them. This can’t be undone.`)) return;
		attachmentsStatus = null;
		try {
			const { deleted, freedBytes } = await api.deleteUnusedAttachments();
			await loadAttachments();
			attachmentsStatus = { ok: true, text: `Deleted ${plural(deleted, 'attachment')} and freed ${formatBytes(freedBytes)}.` };
		} catch (err) {
			attachmentsStatus = failure(err);
		}
	}

	// ---- Backups (admins) ----------------------------------------------------------

	let backups = $state<BackupStatus | null>(null);
	let backupsStatus = $state<Status>(null);
	let backingUp = $state(false);
	const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	function ago(at: number) {
		const minutes = Math.round((Date.now() - at) / 60_000);
		if (minutes < 1) return 'just now';
		if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
		const hours = Math.round(minutes / 60);
		if (hours < 48) return `${plural(hours, 'hour')} ago`;
		return `${plural(Math.round(hours / 24), 'day')} ago`;
	}

	function scheduleText(hours: number) {
		if (hours === 24) return 'every day';
		if (hours === 168) return 'every week';
		if (hours % 24 === 0) return `every ${hours / 24} days`;
		return hours === 1 ? 'every hour' : `every ${hours} hours`;
	}

	async function loadBackups() {
		try {
			backups = await api.backupStatus();
		} catch (err) {
			backupsStatus = failure(err);
		}
	}

	async function backUpNow() {
		backingUp = true;
		backupsStatus = null;
		try {
			await api.createBackup();
			await loadBackups();
			backupsStatus = { ok: true, text: 'Backup made.' };
		} catch (err) {
			backupsStatus = failure(err);
		} finally {
			backingUp = false;
		}
	}

	// ---- People (admins) ----------------------------------------------------------

	let users = $state<ManagedUser[]>([]);
	// ---- API tokens ---------------------------------------------------------------

	let tokens = $state<ApiToken[] | null>(null);
	let tokensStatus = $state<Status>(null);
	let tokenName = $state('');
	let tokenScope = $state<TokenScope>('write');
	let tokenExpiry = $state('90');
	let creatingToken = $state(false);
	/** The secret of the token just created: shown once, until the page is left. */
	let newSecret = $state<{ id: string; secret: string } | null>(null);
	let copied = $state(false);

	async function createToken(e: SubmitEvent) {
		e.preventDefault();
		tokensStatus = null;
		creatingToken = true;
		try {
			const { token, secret } = await api.createToken(tokenName, tokenScope, tokenExpiry === 'never' ? null : Number(tokenExpiry));
			tokens = [token, ...(tokens ?? [])];
			newSecret = { id: token.id, secret };
			copied = false;
			tokenName = '';
		} catch (err) {
			tokensStatus = failure(err);
		} finally {
			creatingToken = false;
		}
	}

	async function copySecret() {
		if (!newSecret) return;
		try {
			await navigator.clipboard.writeText(newSecret.secret);
			copied = true;
		} catch {
			tokensStatus = { ok: false, text: 'Couldn’t copy. Select the token and copy it yourself.' };
		}
	}

	async function revokeToken(t: ApiToken) {
		if (!confirm(`Revoke “${t.name}”? Anything using it stops working straight away.`)) return;
		tokensStatus = null;
		try {
			await api.revokeToken(t.id);
			tokens = (tokens ?? []).filter((x) => x.id !== t.id);
			if (newSecret?.id === t.id) newSecret = null;
			tokensStatus = { ok: true, text: `Revoked “${t.name}”.` };
		} catch (err) {
			tokensStatus = failure(err);
		}
	}

	const tokenExpiryText = (t: ApiToken) =>
		t.expiresAt === null ? 'Never' : t.expiresAt <= Date.now() ? `Expired ${day.format(t.expiresAt)}` : day.format(t.expiresAt);

	let peopleStatus = $state<Status>(null);
	let newUsername = $state('');
	let newUserPassword = $state('');
	let newUserIsAdmin = $state(false);
	let creatingUser = $state(false);
	let resettingId = $state<string | null>(null);
	let resetPassword = $state('');

	onMount(async () => {
		readHash();
		preferences.load();
		try {
			otherSessions = (await api.countOtherSessions()).otherSessions;
		} catch (err) {
			devicesStatus = failure(err);
		}
		loadAttachments();
		api.listTokens().then(
			(r) => (tokens = r.tokens),
			(err) => (tokensStatus = failure(err))
		);
		if (me.isAdmin) {
			try {
				loadBackups();
				users = (await api.listUsers()).users;
			} catch (err) {
				peopleStatus = failure(err);
			}
		}
	});

	// Puts the cursor in the reset-password field as soon as it appears.
	const focusOnShow = (node: HTMLElement) => node.focus();

	const replaceUser = (updated: ManagedUser) => (users = users.map((u) => (u.id === updated.id ? updated : u)));

	async function createUser(e: SubmitEvent) {
		e.preventDefault();
		creatingUser = true;
		peopleStatus = null;
		try {
			const user = await api.createUser(newUsername.trim(), newUserPassword, newUserIsAdmin);
			users = [...users, user];
			peopleStatus = { ok: true, text: `Created an account for ${user.username}. Give them the password privately.` };
			newUsername = newUserPassword = '';
			newUserIsAdmin = false;
		} catch (err) {
			peopleStatus = failure(err);
		} finally {
			creatingUser = false;
		}
	}

	async function toggleAdmin(user: ManagedUser) {
		peopleStatus = null;
		try {
			const updated = await api.updateUser(user.id, { isAdmin: !user.isAdmin });
			replaceUser(updated);
			peopleStatus = {
				ok: true,
				text: updated.isAdmin ? `${user.username} is now an admin.` : `${user.username} is no longer an admin.`
			};
		} catch (err) {
			peopleStatus = failure(err);
		}
	}

	async function saveReset(e: SubmitEvent, user: ManagedUser) {
		e.preventDefault();
		peopleStatus = null;
		try {
			await api.updateUser(user.id, { password: resetPassword });
			resettingId = null;
			resetPassword = '';
			peopleStatus = { ok: true, text: `Set a new password for ${user.username} and signed them out everywhere.` };
		} catch (err) {
			peopleStatus = failure(err);
		}
	}

	async function deleteUser(user: ManagedUser) {
		const notes = user.noteCount ? ` and ${plural(user.noteCount, 'note')}` : '';
		if (!confirm(`Delete ${user.username}’s account${notes}? This can’t be undone.`)) return;
		peopleStatus = null;
		try {
			await api.deleteUser(user.id);
			users = users.filter((u) => u.id !== user.id);
			peopleStatus = { ok: true, text: `Deleted ${user.username}’s account.` };
		} catch (err) {
			peopleStatus = failure(err);
		}
	}
</script>

<svelte:head>
	<title>Settings – Inkwell</title>
</svelte:head>

<svelte:window onhashchange={readHash} />

{#snippet statusLine(status: Status)}
	{#if status}
		<p class="status" class:error={!status.ok} role={status.ok ? 'status' : 'alert'}>{status.text}</p>
	{/if}
{/snippet}

<main class="settings">
	<a class="back" href="/"><ChevronLeft size={18} /> Back to notes</a>
	<h1>Settings</h1>

	<div class="layout">
		<nav class="menu" aria-label="Settings categories" bind:this={menu}>
			<p class="menu-label">Personal</p>
			<ul>
				{#each personal as c (c.id)}
					<li>
						<a href="#{c.id}" aria-current={active === c.id ? 'page' : undefined}>
							<c.icon size={17} aria-hidden="true" />
							{c.label}
						</a>
					</li>
				{/each}
			</ul>
			{#if me.isAdmin}
				<p class="menu-label">Server</p>
				<ul>
					{#each server as c (c.id)}
						<li>
							<a href="#{c.id}" aria-current={active === c.id ? 'page' : undefined}>
								<c.icon size={17} aria-hidden="true" />
								{c.label}
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</nav>

		<div class="content">
			{#if active === 'account'}
				<section class="panel" aria-labelledby="account-heading">
					<header class="panel-head">
						<h2 id="account-heading">Account</h2>
						<p>Your sign-in details and the devices you’re signed in on.</p>
					</header>

					<div class="card profile">
						<span class="avatar" aria-hidden="true">{me.username.slice(0, 1).toUpperCase()}</span>
						<div>
							<p class="profile-name">
								{me.username}
								{#if me.isAdmin}<span class="badge">Admin</span>{/if}
							</p>
							<p class="muted">Member since {day.format(me.createdAt)}</p>
						</div>
					</div>

					<div class="card">
						<h3>Change password</h3>
						<p class="lead">Changing your password signs you out on your other devices.</p>
						<form class="fields" onsubmit={changePassword}>
							<label>
								<span>Current password</span>
								<input type="password" autocomplete="current-password" required bind:value={currentPassword} />
							</label>
							<label>
								<span>New password</span>
								<input type="password" autocomplete="new-password" minlength="8" required bind:value={newPassword} />
								<small>At least 8 characters.</small>
							</label>
							<label>
								<span>Confirm new password</span>
								<input type="password" autocomplete="new-password" minlength="8" required bind:value={confirmPassword} />
							</label>
							{@render statusLine(passwordStatus)}
							<div>
								<button class="btn primary" disabled={changingPassword}>
									{changingPassword ? 'Changing password…' : 'Change password'}
								</button>
							</div>
						</form>
					</div>

					<div class="card">
						<h3>Signed-in devices</h3>
						<p class="lead">
							{#if otherSessions === null}
								Checking where you’re signed in…
							{:else if otherSessions === 0}
								This is the only device signed in to your account.
							{:else}
								You’re also signed in on {plural(otherSessions, 'other device')}.
							{/if}
						</p>
						<button class="btn" disabled={!otherSessions} onclick={signOutOthers}>Sign out other devices</button>
						{@render statusLine(devicesStatus)}
					</div>
				</section>
			{:else if active === 'appearance'}
				<section class="panel" aria-labelledby="appearance-heading">
					<header class="panel-head">
						<h2 id="appearance-heading">Appearance</h2>
						<p>How Inkwell looks on this device.</p>
					</header>

					<div class="card">
						<h3 id="theme-heading">Theme</h3>
						<p class="lead">Saved on this device only, so your phone and computer can differ.</p>
						<div class="theme-options" role="radiogroup" aria-labelledby="theme-heading">
							{#each themes as t (t.value)}
								<label class="theme-option" class:selected={preferences.theme === t.value}>
									<input
										type="radio"
										name="theme"
										value={t.value}
										checked={preferences.theme === t.value}
										onchange={() => preferences.setTheme(t.value)}
									/>
									<t.icon size={20} aria-hidden="true" />
									<span>{t.label}</span>
								</label>
							{/each}
						</div>
					</div>
				</section>
			{:else if active === 'capture'}
				<section class="panel" aria-labelledby="capture-heading">
					<header class="panel-head">
						<h2 id="capture-heading">Quick capture</h2>
						<p>Save links, text and photos from other apps as new notes. Inkwell asks before saving.</p>
					</header>

					<div class="card">
						<h3>From your phone’s Share menu</h3>
						<p class="lead">
							On Android, <a href="https://github.com/sanitydub/inkwell#install-on-your-phone">install Inkwell</a>
							to your home screen. It then appears in the Share menu of other apps: share a web page, some text
							or a photo and pick Inkwell.
						</p>
						<p class="lead small">
							iPhones and iPads don’t let web apps join the Share menu, so use the browser button below in
							Safari instead.
						</p>
					</div>

					<div class="card">
						<h3>From your browser</h3>
						<p class="lead">
							Drag this button to your bookmarks bar. On any web page, click it to save the page, and any
							text you’ve selected, to Inkwell.
						</p>
						<p>
							<!-- A bookmarklet: it runs only when dragged to the bookmarks bar and clicked there. -->
							<a class="btn primary bookmarklet" href={capturePath} onclick={(e) => e.preventDefault()}>
								<Share2 size={15} aria-hidden="true" />Save to Inkwell
							</a>
						</p>
						<p class="lead small">
							Can’t drag it? Add a bookmark by hand and paste this as its address:
						</p>
						<input class="code" readonly value={capturePath} aria-label="Browser button code" onfocus={(e) => e.currentTarget.select()} />
					</div>
				</section>
			{:else if active === 'attachments'}
				<section class="panel" aria-labelledby="attachments-heading">
					<header class="panel-head">
						<h2 id="attachments-heading">Attachments</h2>
						<p>Images and files you paste or drop into notes. Only you can open them.</p>
					</header>

					<div class="card">
						{#if attachments === null}
							<p class="lead">Loading…</p>
						{:else if !attachments.length}
							<p class="lead">No attachments yet. Paste or drop an image or file into a note to add one.</p>
						{:else}
							<div class="summary">
								<div>
									<strong>{plural(attachments.length, 'file')}</strong>
									<span class="muted">· {formatBytes(totalBytes)} in total</span>
									{#if unused.length}
										<p class="muted small">
											{plural(unused.length, 'file')} {unused.length === 1 ? 'isn’t' : 'aren’t'} used in any note.
										</p>
									{/if}
								</div>
								<button class="btn" disabled={!unused.length} onclick={deleteUnused}>
									Delete unused{unused.length ? ` (${unused.length})` : ''}
								</button>
							</div>
							<div class="table-wrap">
								<table>
									<thead>
										<tr>
											<th scope="col">File</th>
											<th scope="col" class="num">Size</th>
											<th scope="col">Used in</th>
											<th scope="col"><span class="visually-hidden">Actions</span></th>
										</tr>
									</thead>
									<tbody>
										{#each attachments as a (a.id)}
											<tr>
												<td class="file"><a href={a.url} target="_blank" rel="noopener">{a.name}</a></td>
												<td class="num">{formatBytes(a.size)}</td>
												<td class="used" class:muted={!a.usedBy.length}>
													{a.usedBy.length
														? a.usedBy.map((n) => (n.title.trim() || 'Untitled') + (n.history ? ' (history)' : '')).join(', ')
														: 'Not used'}
												</td>
												<td class="actions"><button class="btn danger" onclick={() => deleteOneAttachment(a)}>Delete</button></td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
						{@render statusLine(attachmentsStatus)}
					</div>
				</section>
			{:else if active === 'tokens'}
				<section class="panel" aria-labelledby="tokens-heading">
					<header class="panel-head">
						<h2 id="tokens-heading">API tokens</h2>
						<p>Keys that let other apps and scripts read or add notes for you. Keep them private, like a password.</p>
					</header>

					<div class="card">
						<h3>Your tokens</h3>
						{#if newSecret}
							<div class="secret" role="status">
								<p><strong>Copy this token now.</strong> It won’t be shown again.</p>
								<div class="secret-row">
									<input readonly value={newSecret.secret} aria-label="New API token" onfocus={(e) => e.currentTarget.select()} />
									<button class="btn" onclick={copySecret}>{copied ? 'Copied' : 'Copy'}</button>
								</div>
							</div>
						{/if}
						{#if tokens === null}
							<p class="lead">Loading…</p>
						{:else if !tokens.length}
							<p class="lead">You haven’t made any tokens yet.</p>
						{:else}
							<div class="table-wrap">
								<table>
									<thead>
										<tr>
											<th scope="col">Name</th>
											<th scope="col">Access</th>
											<th scope="col">Last used</th>
											<th scope="col">Expires</th>
											<th scope="col"><span class="visually-hidden">Actions</span></th>
										</tr>
									</thead>
									<tbody>
										{#each tokens as t (t.id)}
											<tr>
												<td>{t.name} <span class="muted token-end">…{t.lastFour}</span></td>
												<td>{t.scope === 'read' ? 'Read only' : 'Read & write'}</td>
												<td class:muted={!t.lastUsedAt}>{t.lastUsedAt ? day.format(t.lastUsedAt) : 'Never'}</td>
												<td class:expired={t.expiresAt !== null && t.expiresAt <= Date.now()}>{tokenExpiryText(t)}</td>
												<td class="actions"><button class="btn danger" onclick={() => revokeToken(t)}>Revoke</button></td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
						{@render statusLine(tokensStatus)}
					</div>

					<div class="card">
						<h3>Create a token</h3>
						<p class="lead">
							A token can do what you can, except change account settings, tokens or other accounts. Read-only tokens
							can’t change anything.
						</p>
						<form class="fields" onsubmit={createToken}>
							<label>
								<span>Token name</span>
								<input bind:value={tokenName} maxlength="60" required placeholder="e.g. Phone app, backup script" />
							</label>
							<label>
								<span>Access</span>
								<select bind:value={tokenScope}>
									<option value="write">Read & write</option>
									<option value="read">Read only</option>
								</select>
							</label>
							<label>
								<span>Expires</span>
								<select bind:value={tokenExpiry}>
									<option value="30">In 30 days</option>
									<option value="90">In 90 days</option>
									<option value="365">In a year</option>
									<option value="never">Never</option>
								</select>
							</label>
							<div>
								<button class="btn primary" disabled={creatingToken}>{creatingToken ? 'Creating…' : 'Create token'}</button>
							</div>
						</form>
						<p class="muted small how-to">
							Apps send it as <code>Authorization: Bearer &lt;token&gt;</code>.
						</p>
					</div>
				</section>
			{:else if active === 'people' && me.isAdmin}
				<section class="panel" aria-labelledby="people-heading">
					<header class="panel-head">
						<h2 id="people-heading">People</h2>
						<p>Everyone with an account on this server. Only admins see this.</p>
					</header>

					<div class="card">
						<h3>Accounts</h3>
						<p class="lead">
							{#if data.signupsOpen}
								Anyone who can reach this server can create an account. To stop that, set
								<code>ALLOW_REGISTRATION=false</code>; you can still add people here.
							{:else}
								New sign-ups are turned off, so add people below.
							{/if}
						</p>
						<div class="table-wrap">
							<table>
								<thead>
									<tr>
										<th scope="col">Username</th>
										<th scope="col" class="num">Notes</th>
										<th scope="col">Joined</th>
										<th scope="col"><span class="visually-hidden">Actions</span></th>
									</tr>
								</thead>
								<tbody>
									{#each users as user (user.id)}
										<tr>
											<td>
												{user.username}
												{#if user.isAdmin}<span class="badge">Admin</span>{/if}
												{#if user.id === me.id}<span class="muted">(you)</span>{/if}
											</td>
											<td class="num">{user.noteCount}</td>
											<td>{day.format(user.createdAt)}</td>
											<td class="actions">
												{#if user.id !== me.id}
													{#if resettingId === user.id}
														<form class="reset" onsubmit={(e) => saveReset(e, user)}>
															<input
																use:focusOnShow
																type="password"
																aria-label="New password for {user.username}"
																placeholder="New password"
																autocomplete="new-password"
																minlength="8"
																required
																bind:value={resetPassword}
															/>
															<button class="btn primary">Set password</button>
															<button type="button" class="btn" onclick={() => (resettingId = null)}>Cancel</button>
														</form>
													{:else}
														<button
															class="btn"
															onclick={() => {
																resettingId = user.id;
																resetPassword = '';
															}}>Reset password</button
														>
														<button class="btn" onclick={() => toggleAdmin(user)}>
															{user.isAdmin ? 'Remove admin' : 'Make admin'}
														</button>
														<button class="btn danger" onclick={() => deleteUser(user)}>Delete</button>
													{/if}
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						{@render statusLine(peopleStatus)}
					</div>

					<div class="card">
						<h3>Add a person</h3>
						<p class="lead">Create an account, then give them the password privately.</p>
						<form class="fields" onsubmit={createUser}>
							<label>
								<span>Username</span>
								<input
									autocomplete="off"
									autocapitalize="none"
									spellcheck="false"
									minlength="3"
									maxlength="32"
									required
									bind:value={newUsername}
								/>
							</label>
							<label>
								<span>Password</span>
								<input type="password" autocomplete="new-password" minlength="8" required bind:value={newUserPassword} />
								<small>At least 8 characters. They can change it in Settings.</small>
							</label>
							<label class="check">
								<input type="checkbox" bind:checked={newUserIsAdmin} />
								<span>Make them an admin</span>
							</label>
							<div>
								<button class="btn primary" disabled={creatingUser}>
									{creatingUser ? 'Creating account…' : 'Create account'}
								</button>
							</div>
						</form>
					</div>
				</section>
			{:else if active === 'backups' && me.isAdmin}
				<section class="panel" aria-labelledby="backups-heading">
					<header class="panel-head">
						<h2 id="backups-heading">Backups</h2>
						<p>Copies of every note, notebook, account and attachment on this server. Only admins see this.</p>
					</header>

					<div class="card">
						<h3>Automatic backups</h3>
						{#if backups === null}
							<p class="lead">Loading…</p>
						{:else}
							<p class="lead">
								{#if backups.everyHours > 0}
									On: a backup is made {scheduleText(backups.everyHours)}, and the newest {backups.keep} are kept.
								{:else}
									Off. Set <code>BACKUP_EVERY</code> to a number of hours to turn them on.
								{/if}
							</p>
							<p class="lead">
								{#if backups.backups.length}
									Last backup: <strong>{dateTime.format(backups.backups[0].createdAt)}</strong>
									({ago(backups.backups[0].createdAt)}).
								{:else}
									No backups yet.
								{/if}
							</p>
							{#if backups.lastError}
								<p class="status error" role="alert">
									The last backup failed {ago(backups.lastError.at)}: {backups.lastError.message}
								</p>
							{/if}
						{/if}
						<div class="button-row">
							<button class="btn primary" disabled={backingUp || backups === null} onclick={backUpNow}>
								{backingUp ? 'Backing up…' : 'Back up now'}
							</button>
						</div>
						{@render statusLine(backupsStatus)}
					</div>

					{#if backups?.backups.length}
						<div class="card">
							<h3>Saved backups</h3>
							<p class="lead">Newest first. Download one to keep a copy on another computer or drive.</p>
							<div class="table-wrap">
								<table>
									<thead>
										<tr>
											<th scope="col">Made</th>
											<th scope="col">How</th>
											<th scope="col" class="num">Notes</th>
											<th scope="col" class="num">Size</th>
											<th scope="col"><span class="visually-hidden">Actions</span></th>
										</tr>
									</thead>
									<tbody>
										{#each backups.backups as b (b.name)}
											<tr>
												<td>{dateTime.format(b.createdAt)}</td>
												<td class="muted">{b.reason === 'manual' ? 'By hand' : 'Automatic'}</td>
												<td class="num">{b.notes}</td>
												<td class="num">{formatBytes(b.size)}</td>
												<td class="actions">
													<a class="btn" href="/api/admin/backups/{b.name}" download>Download</a>
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</div>
					{/if}

					{#if backups}
						<div class="card">
							<h3>Where they’re kept</h3>
							<p class="lead">On the server, in <code class="path">{backups.directory}</code></p>
							<p class="lead">
								If that’s the same disk as your notes, a disk failure would lose both. Download a backup now and then,
								or set <code>BACKUP_DIR</code> to a folder on another disk. The README explains how to restore one.
							</p>
						</div>
					{/if}
				</section>
			{/if}
		</div>
	</div>

	<p class="version">
		{data.version === 'development' ? 'Inkwell, development version' : `Inkwell version ${data.version}`}
	</p>
</main>

<style>
	.settings {
		max-width: 64rem;
		margin: 0 auto;
		padding: 1.25rem 1.5rem 5rem;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		margin-left: -0.35rem;
		padding: 0.3rem 0.5rem 0.3rem 0.25rem;
		border-radius: var(--radius);
		color: var(--muted);
		font-size: 0.9rem;
		text-decoration: none;
	}
	.back:hover {
		background: var(--panel);
		color: var(--ink);
	}
	h1 {
		margin: 1.25rem 0 0;
		font-size: clamp(1.7rem, 1.2rem + 1.3vw, 2.3rem);
		font-weight: 650;
		letter-spacing: -0.02em;
	}

	/* Side menu beside one category at a time; on phones the menu becomes a row of tabs. */
	.layout {
		display: grid;
		grid-template-columns: 12.5rem minmax(0, 1fr);
		gap: 2.5rem;
		align-items: start;
		margin-top: 1.75rem;
	}
	.menu {
		position: sticky;
		top: 1.25rem;
	}
	.menu-label {
		margin: 0 0 0.35rem;
		padding: 0 0.65rem;
		color: var(--faint);
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.menu ul {
		margin: 0 0 1.5rem;
		padding: 0;
		list-style: none;
	}
	.menu a {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.65rem;
		border-radius: var(--radius);
		color: var(--muted);
		font-size: 0.925rem;
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
	}
	.menu a:hover {
		background: var(--panel);
		color: var(--ink);
	}
	.menu a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	.version {
		margin: 3rem 0 0;
		color: var(--faint);
		font-size: 0.8rem;
		text-align: center;
	}

	.panel {
		display: grid;
		gap: 1.25rem;
	}
	.panel-head h2 {
		margin: 0 0 0.3rem;
		font-size: 1.35rem;
		font-weight: 650;
		letter-spacing: -0.01em;
	}
	.panel-head p {
		margin: 0;
		color: var(--muted);
	}
	.card {
		padding: 1.25rem 1.35rem;
		border: 1px solid var(--line);
		border-radius: calc(var(--radius) * 1.5);
	}
	h3 {
		margin: 0 0 0.3rem;
		font-size: 1rem;
		font-weight: 600;
	}
	.lead {
		color: var(--muted);
		font-size: 0.9rem;
	}
	.card > :last-child {
		margin-bottom: 0;
	}
	.small {
		font-size: 0.85rem;
	}

	.profile {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.profile p {
		margin: 0;
	}
	.profile-name {
		font-size: 1.05rem;
		font-weight: 600;
	}
	.avatar {
		display: grid;
		place-items: center;
		flex: none;
		width: 3rem;
		height: 3rem;
		border-radius: 50%;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: 1.25rem;
		font-weight: 650;
	}

	.theme-options {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 8.5rem));
		gap: 0.75rem;
	}
	.theme-option {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		padding: 1rem 0.5rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		color: var(--muted);
		cursor: pointer;
	}
	.theme-option:hover {
		background: var(--panel);
	}
	.theme-option.selected {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.theme-option span {
		font-size: 0.875rem;
		font-weight: 500;
	}
	.theme-option input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.theme-option:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 0.75rem;
	}
	.summary p {
		margin: 0.25rem 0 0;
	}
	.button-row {
		margin-top: 1rem;
	}
	.path {
		word-break: break-all;
	}
	a.btn {
		color: inherit;
		text-decoration: none;
	}
	.how-to {
		margin: 1rem 0 0;
	}

	@media (max-width: 760px) {
		.settings {
			padding: 1rem 1rem 4rem;
		}
		.layout {
			grid-template-columns: minmax(0, 1fr);
			gap: 1.25rem;
			margin-top: 1rem;
		}
		.menu {
			position: static;
			display: flex;
			overflow-x: auto;
			margin: 0 -1rem;
			padding: 0 1rem 0.25rem;
			border-bottom: 1px solid var(--line);
			scrollbar-width: none;
		}
		.menu-label {
			display: none;
		}
		.menu ul {
			display: flex;
			margin: 0;
		}
		.menu a {
			padding: 0.55rem 0.75rem;
			border-radius: var(--radius) var(--radius) 0 0;
		}
		.menu a[aria-current='page'] {
			background: transparent;
			box-shadow: inset 0 -2px 0 var(--accent);
		}
		.card {
			padding: 1rem;
		}
		.theme-options {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	p {
		margin: 0 0 1rem;
		max-width: 60ch;
		line-height: 1.55;
	}
	.muted {
		color: var(--muted);
	}
	code {
		font-family: var(--font-mono);
		font-size: 0.85em;
		background: var(--code-bg);
		padding: 0.1em 0.35em;
		border-radius: 4px;
	}
	.badge {
		display: inline-block;
		margin-left: 0.35rem;
		padding: 0.05rem 0.45rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: 0.75rem;
		font-weight: 600;
		vertical-align: 0.1em;
	}

	.fields {
		display: grid;
		gap: 1rem;
		max-width: 22rem;
	}
	label {
		display: grid;
		gap: 0.35rem;
	}
	label > span {
		font-size: 0.875rem;
		font-weight: 600;
	}
	input:not([type='checkbox']),
	select {
		height: 2.4rem;
		padding: 0 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--paper);
	}
	input:not([type='checkbox']):focus,
	select:focus {
		outline: none;
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.check span {
		font-weight: 500;
	}
	input[type='checkbox'] {
		width: 1rem;
		height: 1rem;
		accent-color: var(--accent);
	}
	small {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.token-end {
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	.expired {
		color: var(--danger);
	}
	.secret {
		margin: 0.75rem 0 1rem;
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--accent);
		border-radius: var(--radius);
		background: var(--accent-soft);
	}
	.secret p {
		margin: 0 0 0.5rem;
		font-size: 0.9rem;
	}
	.secret-row {
		display: flex;
		gap: 0.5rem;
	}
	.secret-row input {
		flex: 1;
		min-width: 0;
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	.secret-row .btn {
		height: 2.4rem;
	}
	.bookmarklet {
		cursor: grab;
	}
	.code {
		width: 100%;
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}

	.status {
		margin: 0.75rem 0 0;
		padding: 0.55rem 0.8rem;
		border-radius: var(--radius);
		background: var(--accent-soft);
		color: var(--ink);
		font-size: 0.875rem;
	}
	.status.error {
		background: var(--danger-soft);
		color: var(--danger);
	}

	.table-wrap {
		overflow-x: auto;
		margin: 0 -0.5rem;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	th {
		padding: 0.5rem;
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 600;
		text-align: left;
		border-bottom: 1px solid var(--line);
	}
	td {
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid var(--line);
		white-space: nowrap;
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.actions {
		text-align: right;
	}
	.actions .btn {
		height: 1.85rem;
		padding: 0 0.6rem;
		font-size: 0.8rem;
	}
	.file a {
		color: var(--accent);
		text-decoration-thickness: 1px;
		text-underline-offset: 0.15em;
	}
	.file,
	.used {
		max-width: 16rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.reset {
		display: inline-flex;
		gap: 0.35rem;
	}
	.reset input {
		height: 1.85rem;
		width: 10rem;
		font-size: 0.85rem;
	}
</style>
