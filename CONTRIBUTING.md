# Contributing

Ideas, bug reports, and pull requests are welcome.

## Run it

```sh
git clone https://github.com/dylantarre/agent-tape
cd agent-tape
npm test
node tape.mjs add ~/code/some-project
node tape.mjs
```

There is nothing to install and nothing to build. Edit a file in `web/` and refresh the page. Edit a `.mjs` file and restart Tape.

To try things without touching your own recordings, point Tape at a separate folder:

```sh
export TAPE_STORE=/tmp/tape-test/store TAPE_CONFIG=/tmp/tape-test/config.json
```

## Where things are

| File | What it does |
| --- | --- |
| `tape.mjs` | The `tape` command |
| `recorder.mjs`, `store.mjs`, `skip.mjs` | Recording saves, keeping them, and leaving out what shouldn't be kept |
| `who.mjs`, `chats.mjs` | Matching saves and pictures to agents and chats |
| `library.mjs` | The pictures, video, sound, and pages |
| `server.mjs`, `share.mjs`, `web/` | The viewer and sharing |
| `mcp.mjs`, `talk.mjs`, `skills/` | Using Tape from inside a chat |

## House rules

- **No dependencies.** Node and the browser do everything, plus ffmpeg for video if it is installed.
- **Never lose someone's work.** Putting a file back keeps what was there first. Nothing deletes a recording without being told to.
- **Never state a guess as a fact.** If Tape matched something by time alone, it says "Probably".
- **Nothing leaves the computer.** No accounts, no analytics, no outside requests.
- **It has to stay fast.** Tape should open a day's work in well under a second and zoom smoothly with hundreds of thousands of items.
- Add a test for anything that touches recording, restoring, or matching.

## Good first contributions

- Recognizing another agent's logs. See the top of `who.mjs`.
- A new flag worth a second look. See `flags` in `web/diff.js`. It should be a plain fact, not an opinion.
- Windows support, which nobody has tested yet.
