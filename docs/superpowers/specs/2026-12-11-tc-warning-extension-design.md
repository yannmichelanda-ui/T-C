# T&C Money-Trap Warner — Design

Date: 2026-12-11 · Status: revised (Claude Code helper), awaiting approval

## Intent

When signing up for a service or ticking "I agree to the Terms", the user wants to be warned about
clauses that can **cost them money when something goes wrong** — before they accept.

Real cases that motivated this:
- **Ticombo** (ticket resale): tickets they listed sold after they had sold them elsewhere; the T&C
  allowed a penalty of up to **300% of ticket value** for failing to deliver.
- **BikeMe** (bike rental/subscription): they were charged **€500 because the bike was stolen** —
  theft risk shifted onto the customer.
- **Auto-renewals** that keep charging until cancelled.

The core question the tool answers: **"What could this cost me, and when?"**

## Goals

1. On desktop Chrome, automatically notice when a page asks the user to accept terms (sign-up form,
   "I agree" checkbox/button with a link to Terms/Conditions/AGB/CGV/etc.).
2. Fetch the linked terms document(s) and have Claude extract every clause that can cost the user money:
   - penalties / fines / liquidated damages (Ticombo-type)
   - liability for loss, theft, damage; deposits or fixed charges (BikeMe-type)
   - auto-renewal, minimum terms, cancellation/termination fees, notice periods
   - other surprise fees or charges (admin fees, price changes without consent, chargeback penalties)
3. Show each one as **trigger → cost**, in plain language, e.g.
   "If you can't deliver a ticket you sold → you pay up to 3× the ticket price", with the original
   quote available underneath.
4. Rank by severity so the worst items are seen first; keep the list short.
5. A manual "Check this page" action (toolbar button) for when auto-detection misses, or when the user
   is already on a terms page.

## Non-goals (v1)

- Privacy/data-sharing clauses, content licenses, jurisdiction trivia (unless they carry a money cost).
- Mobile apps, Firefox, Safari.
- Blocking the user from accepting. It warns; the user decides.
- Legal advice or "is this enforceable" judgments.
- Tracking T&C changes over time.

## Anti-goals (failure even if it "works")

- **Noise.** If every page gets ten yellow warnings, the user stops reading them. Harmless boilerplate
  (e.g. "we may charge VAT") must not be flagged high.
- **Silently missing the big one.** If analysis fails (fetch error, page too dynamic, no key), the
  panel must say so plainly, never look like an "all clear".
- Slowing down or breaking the sign-up page.

## Constraints

- **No per-check cost beyond the user's Claude subscription.** No Anthropic API key, no paid API.
  Analysis runs through the **Claude Code CLI** (`claude -p`) already installed and logged in on the
  user's Mac, the same way the user's `diplomatic-briefing` project uses it. Checks count against the
  plan's usage limits.
- The extension never holds or sends a Claude token. Only the local Claude Code CLI talks to Anthropic.
- Chrome Manifest V3 extension (also loads in Edge/Brave). Loaded unpacked; no store publishing.
- Only standard WebExtension APIs, plus native messaging (which Safari also supports), so a Safari
  build stays possible later. Safari needs the extension wrapped in a macOS app via Xcode
  (`safari-web-extension-converter`); out of scope for v1.
- macOS first (the user's machine). The helper should not rule out Linux/Windows later, but only
  macOS is built and tested in v1.
- Terms are public documents; nothing else from the page (form fields, personal data) is sent.
- Terms may be in Spanish, Dutch, German, French, etc. Warnings are shown in English; quotes stay
  in the original language.
- Cache results so the same terms are not re-checked (saves usage and time).

## Approaches considered

First round (with a paid API key): A. Claude reads the whole document; B. keyword rules;
C. keyword prefilter → Claude. The user picked A, then ruled out any per-check cost.

Second round (free to run):

| | Claude Code helper | Chrome built-in AI + keyword filter | Keyword rules only |
|---|---|---|---|
| Quality | High: whole document, odd wording, any language | Medium: misses traps without keywords; small model | Low: noisy, misses rephrasing |
| Speed | ~10–40 s | ~3–20 s | Instant |
| Setup | Claude Code (already installed) + one-command helper install | None (Chrome downloads model; hardware requirements) | None |
| Cost | Subscription usage limits | Free | Free |

Also considered: running `claude -p` in GitHub Actions like `diplomatic-briefing` (1–2 min per
check, extension would need a GitHub token, uses Actions minutes) — too slow for a sign-up moment.
Rejected outright: putting a `claude setup-token` token in the extension and calling the API
directly — against Anthropic's terms.

**Chosen: Claude Code helper** (user's pick), because the motivating clauses are exactly the kind a
keyword filter and a small model miss, and the user already has Claude Code on their Mac.

## How it works

### 1. Detection (content script)
- Runs on all pages. Looks for: checkboxes/buttons/labels whose text mentions accepting terms, near
  a link whose text or URL matches terms-like words in several languages
  (terms, conditions, T&C, ToS, AGB, CGV, condiciones, voorwaarden, …).
- Sign-up/checkout signals (password field, "create account", "register", "book", "pay") raise
  confidence; on a plain footer "Terms" link alone, do nothing.
- Pages can be dynamic: re-check on DOM changes (debounced), e.g. a modal sign-up form appearing.
- On detection, collect the terms link(s) (dedupe; there may be several, e.g. general terms + rental
  terms; cap at ~3) and ask the background worker to analyse them.

### 2. Fetching (background service worker)
- Fetch each URL (host permissions for all sites); HTML → readable text (done in the content script,
  since MV3 service workers have no DOM).
- If the link is a PDF, pass its bytes to the helper, which saves it to a temp file for Claude to read.
- If the fetched HTML has almost no text (JS-rendered terms page), report "couldn't read the terms
  automatically — open them and press Check this page" rather than analysing nothing.
- Manual "Check this page" uses the current tab's rendered text instead of fetching.

### 3. Analysis (local helper → Claude Code)
- The extension talks to a small **native messaging host** ("the helper") installed on the Mac.
  Chrome starts it on demand; it speaks Chrome's length-prefixed JSON over stdin/stdout.
- The helper runs `claude -p --output-format json` with the prompt on stdin and no tools enabled
  (`--tools ""`), so text in a terms document cannot make Claude do anything on the Mac. For a PDF it
  writes the file to a fresh temp directory and enables only the `Read` tool there.
- The prompt asks for a JSON list of clauses, each with `category` (penalty / liability-loss-damage /
  auto-renewal / cancellation-fee / other-fee), `trigger` (plain language), `cost` (amount or
  formula), `severity` (high / medium / low) and `quote` (original language). The extension validates
  the JSON; on invalid output the helper retries once (as `diplomatic-briefing` does).
- Severity guidance: high = large or open-ended cost the user might plausibly trigger (penalties as
  a multiple of price, fixed charges for theft/loss, hard-to-cancel renewals); low = routine. Low items
  are collapsed by default.
- Model: Claude Code's default for the user's plan; changeable in the extension options.
- Timeout 120 s. Usage-limit, not-logged-in, timeout and "Claude Code not found" each produce a
  specific error message.
- Chrome starts the helper with a minimal PATH, so the installer records the absolute path of
  `claude` (from `which claude`) in the helper's config.
- Cache by content hash in `chrome.storage.local`.

**Fallback when the helper isn't installed or Claude Code fails:** the panel offers
"Check with Claude": it copies the terms plus a ready-made question to the clipboard and opens
claude.ai, where the user pastes and sends. Manual, but covered by the subscription.

### 4. Warning UI
- Toolbar badge shows the number of high-severity items (red) or a check when done with none.
- A small panel slides in at the bottom-right of the page (injected, isolated styles), only when at
  least one medium/high item is found, or analysis failed:

```
┌ T&C check — ticombo.com ─────────────── ✕ ┐
│ ⚠ 2 serious, 1 minor                      │
│                                            │
│ ● If you can't deliver a ticket you sold   │
│   → up to 300% of the ticket price         │
│   ▸ show original text                     │
│ ● Listing stays active until you remove it │
│   → you're liable if it sells elsewhere    │
│   ▸ show original text                     │
│ ▸ 1 minor item                             │
└────────────────────────────────────────────┘
```
- While analysing: a compact "Checking terms…" state. Failures: a clear "Couldn't check these terms"
  with the reason and a retry / open-terms action.
- The same results are available in the extension popup.

### 5. Setup
- The extension gets a fixed ID (a `key` in its manifest) so the helper can allow only this extension.
- One install command (`./install-helper.sh`) on the Mac: checks Python 3 and `claude` are present,
  records the `claude` path, copies the helper and writes Chrome's native-messaging manifest to
  `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/`. An uninstall command removes it.
- Options page: "Test helper" button (runs a tiny check end to end) and the model choice.
- If the helper is missing, the panel shows "Helper not installed" with the install command and the
  "Check with Claude" fallback.

## Testing

- Fixture terms documents (synthetic, written for the tests) containing known traps modelled on the
  motivating cases, plus clean documents, in English and at least one other language.
- Unit tests for detection on fixture HTML pages (sign-up form with terms checkbox; footer-only link
  that must NOT trigger; modal sign-up appearing later).
- Helper tested with a fake `claude` executable (canned outputs, errors, timeouts, bad JSON).
- Opt-in live test runs the helper against the fixtures with the real Claude Code on the user's Mac,
  checking that the planted high-severity clauses are found and clean docs produce no high items.

## Calls made by the designer (check these)

- Chrome on macOS only for v1; warn, never block.
- Privacy clauses out of scope for v1.
- Helper written in Python 3 (standard library only); the installer checks it is present.
- Panel appears only for medium/high findings or failures; otherwise just the badge.
- English output regardless of document language.
- Up to ~3 linked documents per page.
- Claude Code's default model unless changed in options.

## Left to the builder

- Exact detection heuristics and word lists; PDF and HTML text-extraction libraries.
- Prompt wording and JSON schema details.
- Build tooling (plain JS vs. TypeScript + bundler) and test framework.
- Panel styling.
