# T&C Money-Trap Warner — Design

Date: 2026-12-11 · Status: approved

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

- Chrome Manifest V3 extension (also loads in Edge/Brave). Loaded unpacked by the user; no store
  publishing required for v1.
- Use only standard WebExtension APIs (no Chrome-only features) so a Safari build is possible later:
  Safari needs the extension wrapped in a macOS app via Xcode (`safari-web-extension-converter`),
  which is out of scope for v1 and must be done on a Mac.
- Analysis via the Anthropic API using the **user's own API key**, entered once in the extension
  options and stored in `chrome.storage.local`. Calls go straight from the extension to the API.
- Terms are public documents, so sending them to the API is acceptable. Nothing else from the page
  (form fields, personal data) is sent.
- Terms may be in Spanish, Dutch, German, French, etc. Analysis must handle any language; warnings
  are shown in English (builder may make the output language a setting).
- Cost target: a few cents per document. Cache results so the same terms are not re-analysed.

## Approaches considered

| | A. AI reads the whole document | B. Keyword rules | C. Keyword prefilter → AI |
|---|---|---|---|
| Catches unusual wording | Yes, and explains it | Often misses / misreads | Misses clauses without keywords |
| Noise | Low | High | Medium |
| Cost | A few cents / doc | Free | Less than A |
| Privacy | Terms sent to Anthropic | Fully local | Snippets sent |

**Chosen: A** (user's pick). The motivating clauses (e.g. "300%" next to many harmless percentages,
theft liability phrased as "loss of the vehicle") are exactly what keyword rules get wrong, and the
user signs up for things rarely, so per-document cost is negligible.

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
- Fetch each URL (host permissions for all sites), extract readable text from HTML.
- If the link is a PDF, extract its text (builder's choice of library).
- If the fetched HTML has almost no text (JS-rendered terms page), report "couldn't read the terms
  automatically — open them and press Check this page" rather than analysing nothing.
- Manual "Check this page" uses the current tab's rendered text instead of fetching.

### 3. Analysis (Claude API)
- One request per document (or the combined docs), using Claude Opus 5.5
  (`claude-opus-5-5`), with server-side refusal fallback enabled.
- Prompt asks for structured JSON: a list of clauses, each with
  `category` (penalty / liability-loss-damage / auto-renewal / cancellation-fee / other-fee),
  `trigger` (when it applies, plain language), `cost` (amount or formula, e.g. "up to 300% of ticket
  price", "€500", "monthly until cancelled"), `severity` (high / medium / low), and `quote`
  (the original sentence, in the original language).
- Severity guidance in the prompt: high = large or open-ended cost the user might plausibly trigger
  (penalties as a multiple of price, fixed charges for theft/loss, hard-to-cancel renewals);
  low = routine/standard. Low items are collapsed by default.
- Very long documents: send whole if within the model's context; otherwise split by section.
- Cache by document URL + content hash in `chrome.storage.local`.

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
- Options page: paste API key, test it. If no key is set, detection still shows a one-line prompt
  "Add your API key to check these terms".

## Testing

- Fixture terms documents (synthetic, written for the tests) containing known traps modelled on the
  motivating cases, plus clean documents, in English and at least one other language.
- Unit tests for detection on fixture HTML pages (sign-up form with terms checkbox; footer-only link
  that must NOT trigger; modal sign-up appearing later).
- Analysis tested against fixtures with the real API in an opt-in test (needs a key), checking that
  the planted high-severity clauses are found and clean docs produce no high items.

## Calls made by the designer (check these)

- Chrome only; warn, never block.
- Privacy clauses out of scope for v1.
- User's own Anthropic API key, stored locally.
- Panel appears only for medium/high findings or failures; otherwise just the badge.
- English output regardless of document language.
- Up to ~3 linked documents per page.

## Left to the builder

- Exact detection heuristics and word lists; PDF and HTML text-extraction libraries.
- Prompt wording, exact model ID, JSON schema details.
- Build tooling (plain JS vs. TypeScript + bundler) and test framework.
- Panel styling.
