# T&C Money-Trap Warner

A Chrome extension that warns you, before you click "I agree", about clauses in terms and conditions that
can cost you money: penalties ("pay up to 300% of the ticket price"), charges for theft or damage
("€500 if the bike is stolen"), automatic renewals, cancellation fees and other surprise fees.

It reads the terms with **Claude Code on your own Mac**, so it uses your Claude plan and costs nothing extra.
Each check counts toward your plan's usage limits.

## How it works

1. On a sign-up or checkout page with an "I agree to the Terms" checkbox or line (English, German, Spanish,
   Dutch, French, Italian or Swedish), the extension downloads the linked terms (up to 3 documents).
2. It hands them to a small helper on your Mac, which runs `claude -p` with all tools switched off, so text
   inside a terms page can't make Claude do anything on your computer.
3. A panel in the bottom-right corner lists each money trap as *when it applies → what it costs*, with the
   original sentence underneath. The toolbar icon shows how many serious ones were found.

![The warning panel on a sign-up page](docs/screenshots/panel.png)

Nothing is blocked: you decide whether to accept. If nothing serious is found, only the icon changes (✓).

## Setup (once, on your Mac)

You need Chrome, [Claude Code](https://claude.com/claude-code) installed and logged in (run `claude` once in
Terminal), Node.js (to build the extension: `brew install node` if you don't have it), and Python 3
(already there on most Macs; otherwise run `xcode-select --install`).

1. Get the code and build the extension:
   ```bash
   git clone https://github.com/yannmichelanda-ui/T-C.git && cd T-C
   ```
   ```bash
   npm install && npm run build
   ```
2. Load it in Chrome: open `chrome://extensions`, switch on **Developer mode** (top right), click
   **Load unpacked** and choose the `dist` folder inside `T-C`.
3. Install the helper, from the same `T-C` folder:
   ```bash
   ./helper/install.sh
   ```
4. In Chrome, open the extension's **Settings** (click its icon → Settings) and press **Test helper**.
   "Helper works." means you're done.

If you ever move the `T-C` folder or reinstall Claude Code, run `./helper/install.sh` again.

## Using it

- Just sign up for things as usual. When terms are found you'll see "Checking terms…" and then the result,
  usually within 10–40 seconds.
- Already on a terms page? Click the extension icon → **Check this page**.
- The same terms are only checked once; the result is remembered.
- Settings lets you pick a model (for example `sonnet` or `haiku` to use less of your plan); leave it empty
  for Claude Code's default.

### If a check fails

The panel says "Couldn't check these terms" and why (helper not installed, Claude Code not logged in, usage
limit reached, took too long). It then offers **Check with Claude**: it copies the terms and a ready-made
question to your clipboard and opens claude.ai. Paste and send. This also uses your subscription.

## Uninstall

```bash
./helper/uninstall.sh
```

Then remove the extension in `chrome://extensions`.

## Safari

Not yet. The extension only uses standard extension features, so a Safari version is possible later: it
needs to be wrapped in a Mac app with Xcode (`xcrun safari-web-extension-converter dist`).

## Development

- `npm test`: extension unit tests (Vitest)
- `npm run test:helper`: helper tests (pytest)
- `npm run test:e2e`: loads the built extension in Chromium with a stand-in for Claude Code
- `TC_LIVE=1 python3 -m pytest helper/tests/test_live.py`: real Claude Code on the made-up terms in
  `tests/fixtures/terms/`
- `npm run typecheck`

Design: `docs/superpowers/specs/2026-12-11-tc-warning-extension-design.md`.
Plan: `docs/superpowers/plans/2026-12-11-tc-warning-extension.md`.
