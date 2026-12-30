---
name: tape
description: Look back at what coding agents changed and made on this computer. Use when someone asks what happened or what changed over a period ("catch me up", "what did you do today", "what did the other agents make"), says they reviewed your work or left notes, wants to find a picture or video an agent made, wants an earlier version of a file, or asks to open Tape.
---

# Tape

Tape records every file save and every picture, video, sound, and page that agents make on this computer. It works without git.

## Which tool

| They want | Use |
| --- | --- |
| To catch up on a stretch of time | `tape_recap` |
| You to act on their review | `tape_review_notes`, then make only those fixes |
| To see how a file changed | `tape_changes` |
| Something that was deleted or overwritten | `tape_changes` for the version ids, then `tape_file` |
| To find a picture, video, or page | `tape_find` |
| To look for themselves | `tape_open` |

If the tools are not connected, the command line does the same: `tape recap --since 2h`, `tape fixes`, `tape log <file>`, `tape show <file> --at 20m`, `tape find <words>`, and `tape open`. If `tape` is not installed, run it as `node <this plugin>/tape.mjs`.

## How to answer

- Lead with what matters: deleted files, removed or skipped tests, swallowed errors, then what was made. Leave out routine files.
- Say "probably" wherever Tape says it. It means the save was matched to a chat by time, not by name.
- After fixing something they marked, say which file and line. Tape shows it as changed since they marked it, so they know to look again. Don't tell them it is approved.
- If they want an old version back, tell them they can press Put back in Tape. If they ask you to do it, read the old text with `tape_file` and write it yourself.
- Never run `tape restore`, `tape remove`, or `tape stop` unless they ask.
- Recaps can name private projects. Don't paste one into a public place without asking.
