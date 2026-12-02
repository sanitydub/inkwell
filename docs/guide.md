# User guide

[← Back to the README](../README.md)

- [Writing](#writing)
- [Formatting](#formatting)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Organising notes](#organising-notes)
- [The Today note](#the-today-note)
- [Quick capture](#quick-capture)
- [Version history](#version-history)
- [Importing notes](#importing-notes)
- [Exporting notes](#exporting-notes)
- [Settings](#settings)

## Writing

Inkwell has one live view: you edit the formatted note directly. Markdown symbols show only on the line you're editing, checkboxes tick with a click, and links and tags open with a click. **Show Markdown** on the toolbar switches to plain text and back.

Notes save as you type. Paste or drop images and files into a note: images show in the note, and other files open with a click.

## Formatting

The toolbar above a note writes the Markdown for you. Click a button again to remove the formatting.

| Format | Shortcut | Markdown |
| --- | --- | --- |
| Bold | Ctrl+B | `**text**` |
| Italic | Ctrl+I | `*text*` |
| Underline | Ctrl+U | `<u>text</u>` |
| Strikethrough | Ctrl+Shift+X | `~~text~~` |
| Highlight | Ctrl+Shift+H | `==text==` (yellow), or `<mark class="hl-green">text</mark>` for green, blue, pink and purple |
| Code | Ctrl+E | `` `text` `` (a fenced block for several lines) |
| Heading 1–3 | Ctrl+Alt+1 / 2 / 3 | `#`, `##`, `###` |
| Bulleted / numbered / task list | Ctrl+Shift+8 / 7 / 9 | `- `, `1. `, `- [ ] ` |
| Link | Ctrl+K (in a note) | `[text](https://…)` |

On a Mac, use ⌘ instead of Ctrl. Quotes and tables are on the toolbar.

- **Line breaks:** each line break shows as a new line, as in Obsidian. Leave a blank line to start a new paragraph.
- **Highlight colours:** pick one with the arrow next to the Highlight button. The button and Ctrl+Shift+H then use that colour, and applying the same colour again removes it.
- **Obsidian:** underline and yellow highlights use the same Markdown as Obsidian, so notes move between the two cleanly. Other highlight colours still show highlighted there, in its default colour.

## Keyboard shortcuts

| Shortcut | What it does |
| --- | --- |
| Ctrl+P | **Quick switcher:** type a few letters of a title to jump to a note. With nothing typed, it lists recent notes. If nothing matches, Enter creates a note with that title. |
| Ctrl+Shift+P | **Command palette:** new note, open today's note, pin, trash, history, download, Show Markdown, sorting, go to a notebook, theme, import, export, Settings, sign out |
| Ctrl+K | Search notes (in a note, it adds a link instead) |
| Ctrl+S | Save now (notes also save as you type) |

On a Mac, use ⌘ instead of Ctrl. Firefox keeps Ctrl+Shift+P for private windows, so there press Ctrl+P and type `>` to get the commands.

## Organising notes

- **Notebooks** group notes. Use **+** next to **Notebooks** in the sidebar to make one. Deleting a notebook keeps its notes.
- **Tags:** type `#` and a word anywhere in a note, like `#recipes`. Tags can be nested, like `#project/inkwell`, and selecting `#project` shows both.
- **Links:** type `[[` to link to another note, with title suggestions as you type. `[[Title|other text]]` shows different text. Each note lists the notes that link to it under **Linked from**. When you rename a note, Inkwell offers to update the links pointing to it.
- **Pins** keep a note at the top of the list.
- **Trash:** notes moved to the trash can be restored until you delete them for good or empty the trash.
- **Sorting:** sort by last edited, created or title, either way round. The choice is saved to your account, so every device uses it.
- **Search** covers titles and text, and matches the start of words as you type.

## The Today note

**Today** at the top of the sidebar opens a note titled with today's date, like `2026-12-02`, and starts it the first time. These notes go in a **Daily notes** notebook. It's also in the command palette, and as a shortcut on the [installed phone app](../README.md#install-on-your-phone).

## Quick capture

Save things from other apps without opening Inkwell first. Inkwell shows what's about to be saved, lets you change the title and pick a notebook, and saves it as a new note.

- **Android:** once Inkwell is [installed](../README.md#install-on-your-phone), it appears in other apps' **Share** menu. Share a web page, some text, or photos and files, and pick Inkwell.
- **Any browser:** in **Settings → Quick capture**, drag the **Save to Inkwell** button to your bookmarks bar. Click it on any web page to save the page's title and address, plus any text you've selected.

iPhones and iPads don't let web apps join the Share menu, so use the browser button in Safari there. If you're signed out, Inkwell asks you to sign in first and then carries on.

## Version history

The clock button above a note opens **History**. Pick a version to see what's different from the note now, or switch to **Full version** to read it formatted. **Restore this version** puts it back. The text it replaces is kept as a version first, so a restore can be undone the same way.

While you edit, Inkwell keeps a version every 10 minutes, and before any big change, such as a large paste or deletion.

Older versions thin out: every version from the last day, one an hour for the last week, and one a day before that, up to 50 per note. Versions are deleted with the note, and aren't included in exports.

## Importing notes

Use **Import** at the bottom of the sidebar to bring in Markdown (`.md`, `.txt`) or Word (`.docx`) files, or a `.zip` of them, such as an Obsidian vault, a Joplin Markdown export, or an Inkwell export.

- **Each file becomes a note.** Its title comes from `title:` in the file's front matter if it has one, otherwise from the file name. `created`, `updated` and `pinned` are kept too. Other front matter stays in the note, so nothing is lost.
- **Folders become notebooks.** Nested folders get a combined name like "Projects / Atlas". Files join an existing notebook with the same name.
- **Word documents** keep headings, bold, italic, underline, strikethrough, highlights, links, lists, quotes and tables. Images, comments and footnotes are left out, and tracked changes are accepted.
- **Images and files** a note links to, including Obsidian `![[embeds]]`, become attachments. Files nothing links to, and app folders like `.obsidian/`, are skipped.
- **Importing the same files twice creates duplicates.**

Inkwell's own export imports back exactly, attachments included. With Docker, uploads can be up to 25 MB. For bigger archives, raise `BODY_SIZE_LIMIT` ([settings](configuration.md#settings)) or import in smaller batches.

## Exporting notes

- **One note:** **Download note as Markdown** in the command palette, or the download button on the note.
- **Everything:** **Export all notes** at the bottom of the sidebar gives a zip with one folder per notebook and one Markdown file per note. Attachments go in an `attachments/` folder, and the notes' links point into it, so the export opens in Obsidian and most Markdown apps. Notes in the trash and version history aren't included.

To keep a full copy of the server, including accounts and history, use [backups](configuration.md#backups) instead.

## Settings

Click your name at the bottom of the sidebar to open **Settings**. Its sections:

- **Account:** change your password (which signs out your other devices), or sign out other devices directly.
- **Appearance:** light, dark, or match your device. The sun/moon button in the sidebar switches it too. This is saved per device.
- **Quick capture:** how to save from your phone's Share menu, and the browser button; see [Quick capture](#quick-capture).
- **Attachments:** every file you've uploaded and the notes that use it. Delete one, or all the ones no note uses. A file only an earlier version uses is marked "(history)" and counts as used, so restoring that version never shows a broken image. Unused files are never deleted automatically.
- **API tokens:** keys for scripts and other apps; see the [API guide](api.md).

Admins also see:

- **People:** everyone with an account on the server. Admins can add accounts (even when sign-ups are closed, which is how to invite people to a private server), reset someone's password (which signs them out everywhere), make someone an admin or remove admin (there's always at least one), and delete an account with all its notes.
- **Backups:** see the backups kept, make one now, and download any of them. See [Backups](configuration.md#backups).

The version of Inkwell that's running is shown at the bottom.

![The Settings page, with its menu of categories (Account, Appearance, Quick capture, Attachments, API tokens, People, Backups) and the admin’s People section open](screenshots/settings.png)
