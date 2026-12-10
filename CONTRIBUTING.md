# Contributing

Thanks for wanting to help.

- **Bugs and ideas:** open an issue on GitHub. For a bug, say which device and
  Obsidian version you're on, what you expected, and what happened instead.
- **Your account or recordings:** write to hello@solidvoicememos.com rather
  than opening an issue, so your details stay private.
- **Code changes:** open an issue first so we can agree on the change. Then:
  1. `npm ci`
  2. `npm test` and `npm run lint` must pass. `npm run e2e` runs the plugin in
     a real headless Obsidian against a fake server.
  3. Keep each change small, with a test for it.

Releases are made by the maintainer with `./release.sh`, after every check
passes.
