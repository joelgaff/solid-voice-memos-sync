# Solid Voice Memos Sync

Brings your [Solid Voice Memos](https://solidvoicememos.com) recordings into
your vault: one note per memo, with its title, date, transcript and a way to
listen. New memos arrive on their own every few minutes while Obsidian is
open.

![A memo's note in Obsidian: its title, date, transcript and a link to listen, in the Solid Voice Memos folder](images/note.png)

## Turn it on in one place only

> **Sync memos on one device only.** If your vault syncs between devices,
> through Obsidian Sync, iCloud, Syncthing, LiveSync or anything else, your
> memo notes reach the other devices on their own. Two devices syncing memos
> into the same vault would both create each new note, and you'd get
> duplicates.

The plugin helps you keep to this:

- The device where you click **Connect** is the one that syncs.
- If the plugin's settings reach another device, for example through
  Obsidian Sync, the plugin there stands by and tells you so. Turn on **Sync
  on this device** only to move syncing to it, for example from an old
  computer to a new one.
- When you connect, Solid Voice Memos warns you if Obsidian is already
  connected somewhere else on your account. A separate vault that doesn't sync
  with the first is fine.

## Requirements

- **A Solid Voice Memos account.** Solid Voice Memos needs a subscription
  after its free trial. This plugin itself is free.
- Obsidian 1.8.7 or later, on a computer, iPhone, iPad or Android.

## Setting up

1. Install **Solid Voice Memos Sync** from Community plugins and turn it on.
2. In its settings, click **Connect**. Your browser opens Solid Voice Memos.
   Sign in if asked, then click **Connect** to approve this vault.
3. Your browser hands you back to Obsidian, and your memos start arriving in
   the **Solid Voice Memos** folder.

## Settings

![The plugin's settings: account, sync on this device, folder, audio and how often it syncs](images/settings.png)

- **Folder:** where new memo notes go. Notes you move elsewhere keep syncing.
- **Download audio:**
  - **Don't download** (the default): each note links to the memo on Solid
    Voice Memos, where you can listen.
  - **New memos only:** memos uploaded from now on also have their audio saved
    in the vault and play inside the note.
  - **All memos, past ones too:** the same, and the audio of memos already in
    the vault is fetched right away.

  Notes with saved audio keep a link to Solid Voice Memos under the player,
  for devices that don't have the audio file. Turning downloads off never
  deletes audio you already have.
- **Audio folder:** where saved audio goes.
- **Sync every:** 5, 15, 30 or 60 minutes. It also syncs when Obsidian starts.
- **Sync on this device:** see above.

## What it writes

Each memo note has frontmatter (`svm_id`, `recorded_at`, `updated_at`,
`duration`, `source`, and for a set-aside memo `svm_set_aside` and the
`set-aside` tag) and a block between
`<!-- solid-voice-memos:start -->` and `<!-- solid-voice-memos:end -->`
holding the title, date, transcript and the player or link.

- The plugin only ever changes that block and its own frontmatter keys. Add
  your own notes, tags and frontmatter anywhere else and they stay.
- A memo you set aside in Solid Voice Memos (a conversation, the kids
  singing, anything that isn't your own thoughts) keeps its note, transcript
  and audio. The note also gets the tag `set-aside` and the property
  `svm_set_aside: true`. Putting the memo back takes both out. They follow
  Solid Voice Memos each time the note is written, so set aside or put back
  there, not by editing the note. Your other tags stay as they are.
- A note you delete stays deleted. A memo you move to the trash in Solid Voice
  Memos leaves its note alone.
- A memo whose title arrives after its note was made has its note renamed
  once. A note you renamed yourself keeps your name.

## Network use

The plugin connects to:

- **solidvoicememos.com**, to read your memos, transcripts and audio links,
  and to end the connection when you click **Disconnect**. It reads; it never
  changes your memos.
- **Cloudflare storage**, only when audio download is on, to fetch each
  memo's audio through a short-lived link from Solid Voice Memos.

The connection is named after your device type and vault, for example
"Obsidian (Mac · Notes)", so you can tell connections apart on the Devices
page. Solid Voice Memos records when each connection was last used. The
[privacy policy](https://solidvoicememos.com/privacy) covers what it keeps.
The plugin has no telemetry and no ads.

## Disconnecting

**Disconnect** in the plugin's settings ends the connection on both sides.
You can also remove the connection from the **Devices** page on Solid Voice
Memos, and the plugin disconnects on its next sync.

## Source and license

This plugin is not open source. Its code is published here so you can see
what it does, under an all-rights-reserved license: you may install and use
it with your own Solid Voice Memos account, but not copy, modify or
redistribute it. See [LICENSE](LICENSE).

## Help

Write to the support address on [solidvoicememos.com](https://solidvoicememos.com).
