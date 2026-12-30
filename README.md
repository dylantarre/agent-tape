<div align="center">

<img src="assets/cover.webp" alt="Tape. Rewind everything your agents make. A strip of web pages, code, and logos on a timeline, with everything after the yellow playhead faded out." width="100%">

# Tape

### Rewind everything your coding agents make.

Agents work faster than anyone can read. Tape records every code change, picture, video, and page they make on your computer and puts it all on one timeline. Look at a whole day, zoom in to a single line, and put back anything that went wrong.

[![Claude Code plugin](https://img.shields.io/badge/Claude_Code-plugin-d97757)](#use-it-from-the-chat)
[![Codex](https://img.shields.io/badge/Codex-MCP-10a37f)](#use-it-from-the-chat)
[![Checks](https://github.com/dylantarre/agent-tape/actions/workflows/check.yml/badge.svg)](https://github.com/dylantarre/agent-tape/actions/workflows/check.yml)
[![No dependencies](https://img.shields.io/badge/dependencies-0-17181a)](package.json)
[![MIT license](https://img.shields.io/badge/license-MIT-17181a)](LICENSE)

[Install](#install) · [Review code](#review-what-changed) · [Pictures and video](#see-every-picture-and-video) · [Use it from the chat](#use-it-from-the-chat) · [Privacy](#privacy) · [FAQ](#faq)

</div>

<img src="assets/zoom.webp" alt="Zooming from a full day of work down to the lines of one change, then back out to the whole day" width="100%">

<p align="center"><a href="https://github.com/dylantarre/agent-tape/releases/download/v0.1.0/tape-wide.mp4"><b>Watch the 37-second video, with sound</b></a></p>

```sh
npm install -g github:dylantarre/agent-tape
tape add ~/code/my-app
tape
```

Free, open source, and entirely on your computer. It works with or without git.

## See the whole day at once

Pick an hour, a day, a week, or everything. Code, pictures, video, sound, and pages from every project share one clock, so you can see what was going on at any moment. Zoom in until you're reading the lines that changed. Press <kbd>Esc</kbd> to come all the way back out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/overview-dark.webp">
  <img src="assets/overview-light.webp" alt="The overview: a day of code changes, landing pages, posters, and films in rows on one timeline" width="100%">
</picture>

**Since last visit** shows only what happened while you were away, which is a good place to start in the morning.

## Review what changed

Tape adds up everything that happened to a file over the time you picked and shows it as one change, however many times it was saved. Nothing has to be committed first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/review-dark.webp">
  <img src="assets/review-light.webp" alt="The code view: files on the left, one file's changes in the middle with a flag that says an error is swallowed, and a timeline of changes below" width="100%">
</picture>

1. Press <kbd>K</kbd> if a file is good. Tape moves on to the next one.
2. Press <kbd>X</kbd> if it needs a fix, and type what's wrong.
3. Tell your agent **"fix what I marked in Tape."**

If a file changes after you checked it, it comes back to be checked again.

**Flags point to the changes worth reading first:**

| Flag | What Tape saw |
| --- | --- |
| **Tests removed** | A test, or a whole test file, is gone |
| **Test skipped or singled out** | `it.skip`, `it.only`, `@skip`, and similar |
| **An error is swallowed** | An empty `catch`, `except: pass`, or `\|\| true` |
| **A check was silenced** | `@ts-ignore`, `eslint-disable`, `# noqa`, and similar |
| **File deleted** | It was there, and now it isn't |
| **Affects deploys or data** | Workflows, Dockerfiles, Terraform, migrations, and SQL |
| **Mostly rewritten** | Most of the file was replaced |
| **Dependencies or settings changed** | `package.json`, `pyproject.toml`, `go.mod`, and similar |
| **Left a to-do** | `TODO`, `FIXME`, or "not implemented" |

Flags are plain facts about the change. Whether it's right is still your call.

## Put it back

Slide back to when it worked, and press **Put back**. Tape saves what's there now first, so you can undo the undo.

<img src="assets/rewind.webp" alt="Rewinding past a deleted file to its last good version, then putting it back" width="100%">

Tape keeps every save, not only every commit. That covers the version your agent wrote at 2:14, broke at 2:16, and never committed. You can also copy the whole project as it was at any moment into a new folder:

```sh
tape copy ~/before-it-broke --at 2h
```

## See every picture and video

Generated images end up scattered across chats, temp folders, and projects. Tell Tape which folders to watch, and they all turn up in one place, including what was there before you installed it.

```sh
tape add ~/Pictures/generated --assets
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/assets-dark.webp">
  <img src="assets/assets-light.webp" alt="The assets view: a logo film paused partway through, with a strip of other films and pictures below it" width="100%">
</picture>

- **Press <kbd>Space</kbd>** to play through everything, at up to 20 items a second, or fit the whole period into one minute.
- **Drag across a video** on the strip to scrub it without opening it.
- **Press <kbd>G</kbd>** to see the whole period as a wall.
- **Press <kbd>K</kbd> to keep** the good ones. Tape makes its own copy, so they survive even if the original is deleted.
- **Search** by file name, folder, chat, or your own notes.
- **See which chat made it**, so you can go back and ask for more.

## Share the good part

Press <kbd>E</kbd> on any stretch of time to turn it into a picture, a video clip, or a web page in a single file. Pick tall, square, or wide, and click anything you'd rather leave out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/share-dark.webp">
  <img src="assets/share-light.webp" alt="The share window, making a tall clip of a day of work" width="100%">
</picture>

File names, chat names, and code are hidden unless you turn them on. The file is made on your computer, and nothing is uploaded.

## Use it from the chat

Ask from the conversation you're already in. Tape answers there, or opens at the right spot.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/chat-dark.webp">
  <img src="assets/chat-light.webp" alt="A Tape recap inside a chat: how many files changed, which ones to look at first, and small pictures of what was made" width="620">
</picture>
</p>

| Say | What happens |
| --- | --- |
| "Catch me up on the last three hours" | A recap across every project and every agent, with what to look at first |
| "Fix what I marked in Tape" | Your agent reads your review notes and fixes only those |
| "What did the other agents make today?" | It can see work from chats it was never part of |
| "Get back the version from before you broke it" | It finds the earlier save and gives you the text |
| "Find the green otter logo" | It returns the full path of the file, from any project |
| "Open that in Tape" | The viewer opens at that moment |

**Claude Code**, as a plugin:

```
/plugin install tape --marketplace dylantarre/agent-tape
```

**Codex:**

```sh
codex mcp add tape -- tape mcp
```

**Anything else that supports MCP:** run `tape mcp`. In apps that show MCP cards, the recap comes with pictures and buttons. Everywhere else, it's text.

## Install

You need [Node](https://nodejs.org) 22.15 or newer on macOS or Linux. Windows hasn't been tested.

```sh
npm install -g github:dylantarre/agent-tape
```

Then tell Tape what to look after, and start it:

```sh
tape add ~/code/my-app                   # a code project
tape add ~/Pictures/generated --assets   # a folder of pictures and video
tape                                     # start recording and open the viewer
```

`tape` records for as long as it's running. To leave it going in the background, use `tape open`, and stop it with `tape stop`. If files change while Tape is off, it catches up the next time it starts, as one step.

[ffmpeg](https://ffmpeg.org) is optional. Tape uses it for video previews and for making clips: `brew install ffmpeg` or `sudo apt install ffmpeg`.

> [!TIP]
> Recordings go in `~/.tape`. To keep them on another drive, run `tape store /Volumes/Big/tape`. If that drive is unplugged, Tape says so and stops. It won't quietly start filling your main disk.

## Commands

| Command | What it does |
| --- | --- |
| `tape` | Record your folders and open the viewer |
| `tape open --since 2h` | Open the viewer at a stretch of time, starting Tape if needed |
| `tape recap --since yesterday` | What was made and changed, in words |
| `tape fixes` | What you marked to fix, ready to hand to an agent |
| `tape log src/app.js` | Every save of a file, and who made it |
| `tape show src/app.js --at 14:32` | A file as it was |
| `tape restore src/app.js --at 20m` | Put a file back |
| `tape copy <new folder> --at 2h` | The whole project as it was, in a new folder |
| `tape find otter logo` | Find a picture, video, sound, or page |
| `tape status` | What's recorded, and how much space it uses |

Times can be `10m`, `2h`, `yesterday`, `14:32`, or `"2026-12-29 14:32"`. Run `tape help` for the rest.

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Everywhere |
| --- | --- |
| <kbd>←</kbd> <kbd>→</kbd> | One back, one forward. Hold <kbd>Shift</kbd> for ten at a time |
| <kbd>Space</kbd> | Play through everything |
| <kbd>+</kbd> <kbd>−</kbd> | Zoom |
| <kbd>Tab</kbd> | Overview, Code, Assets |
| <kbd>Esc</kbd> | Back out |
| <kbd>E</kbd> | Share |
| <kbd>/</kbd> | Find |
| <kbd>?</kbd> | Every shortcut for where you are |

| Key | Code | Assets |
| --- | --- | --- |
| <kbd>K</kbd> | Good | Keep |
| <kbd>X</kbd> | Needs a fix | Pass |
| <kbd>M</kbd> | Write a note | Write a note |
| <kbd>U</kbd> | Clear your mark | Clear your mark |
| <kbd>N</kbd> <kbd>P</kbd> | Next change, previous change | |
| <kbd>G</kbd> | | Wall of everything |
| <kbd>,</kbd> <kbd>.</kbd> | | One video frame back, forward |
| <kbd>F</kbd> | First change | Fill the window |

</details>

## How it knows who did it

Claude Code and Codex keep logs of what they do. Tape reads those logs on your computer and matches each save to the chat that made it.

- If an editing tool named the file, Tape says who made the change.
- If a command was running when the file changed, that's good evidence but not proof, so Tape says **"Probably."**
- If two agents fit, or none do, Tape doesn't name one. It may have been you.

Tape keeps the agent, the chat's name, and the tool. It doesn't copy your prompts or commands into its recordings.

## Privacy

Everything stays on your computer. There are no accounts and no analytics, and Tape itself never contacts another server. The viewer only answers your own machine.

**Tape doesn't record:**

- Files that usually hold secrets, such as `.env`, private keys, `.npmrc`, and `credentials.json`
- The contents of any text file with a recognizable key or password inside it
- Anything your `.gitignore` skips, plus `node_modules` and other generated folders
- Files over 10 MB in code projects

`tape status` lists the files it left out for a key or for size, so you know what isn't covered.

No filter catches every secret. Recordings aren't encrypted, so treat that folder like your code. To erase a project's recording, delete its folder there. When you view a web page an agent made, that page can load its own fonts and images from the web, the same as in any browser.

**Tape is careful with your files, too.** It only changes one when you press **Put back** or an undo button, or run `tape restore`, and it keeps what was there first. It stops recording when the drive has less than 2 GB free. [How to report a security problem](SECURITY.md).

## FAQ

<details>
<summary><b>Why not just use git?</b></summary>

Use both. Git has what someone decided to commit. Tape has everything in between, including work that was overwritten or deleted before any commit, along with the pictures and video that never go in a repository. Tape never touches your git history.
</details>

<details>
<summary><b>How is this different from checkpoints in my coding agent?</b></summary>

Checkpoints belong to one chat. Tape covers every chat, your own edits, and files changed by scripts, and it's still there after the chat is gone.
</details>

<details>
<summary><b>How much can it handle?</b></summary>

A library of 230,000 pictures, videos, and pages opens in about half a second and zooms at 60 frames a second on an M1 Max.
</details>

<details>
<summary><b>How much space does it use?</b></summary>

Each version of a file is compressed and stored once, even if it's saved a hundred times. Pictures and video stay where they are, with a small preview kept by Tape, until you press Keep. `tape status` shows the total.
</details>

<details>
<summary><b>Does it work with other agents?</b></summary>

Recording works with anything that saves files. Names and chats currently come from Claude Code and Codex. To see another agent recognized, [open a request](https://github.com/dylantarre/agent-tape/issues/new?template=agent.yml).
</details>

<details>
<summary><b>I already have a <code>tape</code> command.</b></summary>

There's a well-known JavaScript testing tool with the same command name. If you've installed it globally, clone this repository and run `node tape.mjs` instead. Don't use `npx tape`, which gets you the testing tool.
</details>

<details>
<summary><b>How do I remove it?</b></summary>

Run `tape stop`, then `npm uninstall -g agent-tape`. Your recordings stay in `~/.tape` until you delete that folder. Settings are in `~/.config/tape`.
</details>

## Contributing

Bug reports, ideas, and pull requests are welcome. There's nothing to build: clone it, run `node tape.mjs`, and edit. [Start here](CONTRIBUTING.md).

## Credits

Made by [Dylan Tarre](https://dylantarre.com) with Claude Code. The look began with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, picked from a side-by-side comparison run with [Taste Test](https://github.com/dylantarre/taste-test). The type is IBM Plex. The projects and brands in the screenshots are made up. [Full notices](NOTICE.md).

[MIT](LICENSE)
