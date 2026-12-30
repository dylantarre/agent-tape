# Security

Tape keeps copies of your code, so security problems matter here. Please [report them privately](https://github.com/dylantarre/agent-tape/security/advisories/new) instead of opening an issue.

Worth reporting: anything that lets another website, another person on your network, or a file Tape displays read your recordings, change your files, or run code. So is a kind of password or key file that Tape records when it should skip it.

Please leave real secrets and private code out of the report. The newest version is the one that gets fixes.

## What protects your recordings

- The viewer only answers requests from your own computer, and only ones addressed to `127.0.0.1` or `localhost`.
- Anything that changes a file needs a random key that is made each time Tape starts and given only to the viewer's own page.
- HTML files your agents made are shown in a sandbox, so their scripts can't reach Tape.
- Recordings are not encrypted. Anyone who can read your home folder can read them, the same as your code.
