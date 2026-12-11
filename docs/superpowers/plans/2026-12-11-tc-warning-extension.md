# T&C Money-Trap Warner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome MV3 extension that spots "accept the terms" moments on sign-up pages, has Claude extract every clause that can cost the user money, and shows them as trigger → cost warnings before the user accepts.

**Architecture:** The content script detects terms prompts, asks the background worker to fetch the linked documents, turns HTML into text itself (service workers have no DOM), and sends the texts to the background for analysis. The background calls the Claude API with structured output, caches by content hash, sets the toolbar badge, and returns findings. The content script renders a panel in a shadow root. PDFs are sent to Claude as `document` blocks, so no PDF library is needed.

**Tech Stack:** TypeScript, esbuild, `@anthropic-ai/sdk` (browser mode), `zod`, `@mozilla/readability`, Vitest + jsdom, Playwright (pre-installed Chromium) for one end-to-end test.

**Spec:** `docs/superpowers/specs/2026-12-11-tc-warning-extension-design.md`

## Global Constraints

- Manifest V3; only standard WebExtension APIs (`chrome.runtime`, `chrome.storage.local`, `chrome.action`, content scripts). No `offscreen`, `sidePanel` or other Chrome-only APIs (keeps Safari possible).
- API key entered by the user, stored only in `chrome.storage.local` under key `apiKey`. Nothing from the page except the terms documents is sent anywhere.
- Model `claude-opus-5-5`, `output_config.effort: "medium"`, structured output via `output_config.format`; refusal fallback enabled (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). Client created with `dangerouslyAllowBrowser: true`.
- Warnings in English; quotes kept in the original language.
- At most 3 terms documents per page.
- Warn, never block: the extension never prevents clicks or form submission.
- A failure must render as "Couldn't check these terms" with the reason, never as an all-clear.
- Panel only appears for ≥1 high/medium finding or an error; otherwise only the badge changes.
- Fixtures in tests are synthetic text written for this project; never copied real company T&Cs.

## Review Focus

1. **Sign-up form appears after load (SPA/modal):** detection re-runs on DOM changes (debounced 500 ms) and analyses a given set of links only once per page. Test: Task 7, `orchestrator.test.ts › analyses same links once`.
2. **Odd terms links:** relative hrefs resolve against the page URL; `javascript:`, `#`, and `mailto:` links are dropped; duplicates removed. Test: Task 2, `detect.test.ts › normalises links`.
3. **JS-rendered terms page yields almost no text:** under 500 characters → `unreadable` error with the "open the terms and press Check this page" message, not an empty "ok". Test: Task 3, `htmlToText.test.ts › flags near-empty pages` and Task 7 orchestrator test.
4. **API failures:** 401 bad key, 429, network failure, `stop_reason: "refusal"`, `stop_reason: "max_tokens"`, or unparsed output each give `status: "error"` with a specific reason. Test: Task 5, `analyze.test.ts › maps failures`.
5. **Non-English sign-up pages:** "Ich akzeptiere die AGB", "Acepto los términos y condiciones", "Ik ga akkoord met de algemene voorwaarden", "J'accepte les CGV" are detected. Test: Task 2, `detect.test.ts › multilingual`.

---

## File Structure

```
manifest.json                 MV3 manifest (copied to dist/)
package.json, tsconfig.json, build.mjs, vitest.config.ts
src/shared/types.ts           Finding, AnalysisResult, message types
src/shared/findings.ts        sortFindings, summarize, shouldShowPanel
src/content/detect.ts         detectTermsPrompt(doc, pageUrl)
src/content/htmlToText.ts     htmlToText(html, url)
src/content/panel.ts          mountPanel / renderPanel (shadow DOM)
src/content/orchestrator.ts   Orchestrator class: detect → fetch → extract → analyze → render
src/content/index.ts          entry: MutationObserver + manual-check listener
src/background/fetchDoc.ts    fetchDoc(url)
src/background/analyze.ts     prompt, zod schema, analyzeDocs(...)
src/background/cache.ts       cacheKey, getCached, setCached
src/background/index.ts       entry: message router, badge, API client
src/options/options.html|ts   API key entry + test button
src/popup/popup.html|ts       results for current tab + "Check this page"
tests/fixtures/*.html|txt     synthetic pages and terms
tests/**/*.test.ts            unit tests
tests/e2e/extension.spec.ts   Playwright end-to-end
tests/live/analyze.live.test.ts  opt-in real-API test
```

---

### Task 1: Scaffold, shared types and findings helpers

**Files:**
- Create: `package.json`, `tsconfig.json`, `build.mjs`, `vitest.config.ts`, `manifest.json`, `.gitignore` (`node_modules`, `dist`)
- Create: `src/shared/types.ts`, `src/shared/findings.ts`
- Test: `tests/shared/findings.test.ts`

**Interfaces:**
- Produces (`src/shared/types.ts`):
  ```ts
  export type Severity = "high" | "medium" | "low";
  export type Category = "penalty" | "liability_loss_damage" | "auto_renewal" | "cancellation_fee" | "other_fee";
  export interface Finding { category: Category; trigger: string; cost: string; severity: Severity; quote: string; }
  export type ErrorReason = "no_key" | "fetch_failed" | "unreadable" | "api_error" | "bad_key" | "rate_limited" | "refusal" | "truncated";
  export type AnalysisResult =
    | { status: "ok"; findings: Finding[]; docUrls: string[] }
    | { status: "error"; reason: ErrorReason; message: string; docUrls: string[] };
  export type TermsDoc = { url: string; kind: "text"; text: string } | { url: string; kind: "pdf"; base64: string };
  export type FetchResult = { ok: true; kind: "html"; html: string } | { ok: true; kind: "pdf"; base64: string } | { ok: false; message: string };
  export type Msg =
    | { type: "fetchDoc"; url: string }                     // → FetchResult
    | { type: "analyze"; docs: TermsDoc[] }                 // → AnalysisResult
    | { type: "error"; result: AnalysisResult }             // content → bg, for badge/popup
    | { type: "getTabResult" }                              // popup → bg → AnalysisResult | null
    | { type: "checkThisPage" };                            // popup → content
  ```
- Produces (`src/shared/findings.ts`):
  `sortFindings(f: Finding[]): Finding[]` (high → medium → low, stable), `summarize(f: Finding[]): { high: number; medium: number; low: number }`, `shouldShowPanel(r: AnalysisResult): boolean`.

- [ ] **Step 1:** `npm init`, install dev deps `typescript esbuild vitest jsdom @types/chrome @playwright/test` and deps `@anthropic-ai/sdk zod @mozilla/readability`. `build.mjs` bundles `src/content/index.ts`, `src/background/index.ts` (ESM), `src/options/options.ts`, `src/popup/popup.ts` into `dist/`, copies `manifest.json` and the two HTML files. Scripts: `build`, `test` (vitest run), `test:e2e`, `test:live`. Manifest: `permissions: ["storage"]`, `host_permissions: ["<all_urls>"]`, content script on `<all_urls>` at `document_idle`, background `service_worker: "background.js", type: "module"`, action popup, options page.
- [ ] **Step 2: Write the failing tests**
  ```ts
  test("sortFindings orders high, medium, low and keeps order within a level", ...)
  // input [low A, high B, medium C, high D] → [B, D, C, A]
  test("summarize counts by severity", ...)          // → { high: 2, medium: 1, low: 1 }
  test("shouldShowPanel: true for errors", ...)
  test("shouldShowPanel: true with a medium finding, false with only low or none", ...)
  ```
- [ ] **Step 3:** Run `npx vitest run tests/shared` → FAIL (module not found).
- [ ] **Step 4:** Implement `src/shared/types.ts` and `src/shared/findings.ts`; stub entry files so `npm run build` succeeds.
- [ ] **Step 5:** Run `npx vitest run tests/shared` → PASS; `npm run build` → `dist/manifest.json` exists.
- [ ] **Step 6:** Commit `feat: scaffold extension and shared types`.

---

### Task 2: Detecting terms prompts

**Files:**
- Create: `src/content/detect.ts`
- Test: `tests/content/detect.test.ts`, fixtures `tests/fixtures/pages/*.html`

**Interfaces:**
- Produces:
  ```ts
  export interface Detection { termsUrls: string[]; confidence: "high" | "low"; }
  export function detectTermsPrompt(doc: Document, pageUrl: string): Detection | null;
  ```
  Returns `null` when nothing qualifies; `confidence: "high"` when the page also has a sign-up/checkout signal. The orchestrator only acts on `"high"`.

Rules (word lists are case-insensitive, accent-insensitive):
- **Terms link:** `<a>` whose text or href matches `terms|conditions|t&c|tos|terms of (use|service)|agb|cgv|cgu|condiciones|términos|voorwaarden|condizioni|nutzungsbedingungen|geschäftsbedingungen`.
- **Accept context:** the link is inside, or is a sibling of, a `label`/element containing a checkbox, or the nearest block (≤3 ancestors) has text matching `agree|accept|akzeptier|acepto|aceptar|akkoord|accepte|accetto|by (creating|signing|continuing|registering)`.
- **Sign-up signal (for "high"):** the document has `input[type=password]`, or a button/submit whose text matches `sign up|create account|register|registr|book|pay|checkout|continue|crear cuenta|account aanmaken|konto erstellen|créer un compte|inscri`.
- Links in `footer`/`nav` with no accept context are ignored.
- Normalise: resolve relative hrefs against `pageUrl`; drop `javascript:`, `mailto:`, and pure-`#` hrefs; strip fragments; dedupe; keep first 3.

- [ ] **Step 1: Write the failing tests** (each loads a fixture into `new JSDOM(html).window.document`)
  ```ts
  test("signup form with 'I agree to the Terms' checkbox → high, one url")      // signup-checkbox.html
  test("'By creating an account you agree to our Terms and Privacy' text → high") // signup-bycreating.html
  test("footer-only Terms link → null")                                          // footer-only.html
  test("accept checkbox but no signup signal → low")                              // newsletter-consent.html
  test("multilingual", ...) // 4 inline snippets (DE AGB, ES términos, NL voorwaarden, FR CGV) each with a password field → high
  test("normalises links", ...)
  // hrefs ["/terms", "/terms#fees", "javascript:void(0)", "#", "https://x.com/rental-terms", "/a", "/b"] on page "https://shop.example/signup"
  // → ["https://shop.example/terms", "https://x.com/rental-terms", ...] deduped, no javascript/#, length ≤ 3
  ```
- [ ] **Step 2:** Run `npx vitest run tests/content/detect.test.ts` → FAIL.
- [ ] **Step 3:** Implement `detectTermsPrompt`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: detect terms-acceptance prompts`.

---

### Task 3: HTML to text

**Files:**
- Create: `src/content/htmlToText.ts`
- Test: `tests/content/htmlToText.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const MIN_TERMS_CHARS = 500;
  export function htmlToText(html: string, url: string): { ok: true; text: string } | { ok: false; reason: "unreadable" };
  ```
  Parse with `DOMParser`, run `@mozilla/readability` on it; if Readability returns null, fall back to `body.textContent`. Collapse whitespace but keep paragraph breaks. Under `MIN_TERMS_CHARS` → `{ ok: false, reason: "unreadable" }`.

- [ ] **Step 1: Write the failing tests**
  ```ts
  test("extracts the article text and drops nav/script", ...) // fixture terms page: result contains the penalty sentence, not "<script>" content or nav labels
  test("flags near-empty pages", ...) // '<div id="root"></div><script>…</script>' → { ok: false, reason: "unreadable" }
  ```
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: extract readable text from terms pages`.

---

### Task 4: Fetching documents (background)

**Files:**
- Create: `src/background/fetchDoc.ts`
- Test: `tests/background/fetchDoc.test.ts`

**Interfaces:**
- Produces: `export async function fetchDoc(url: string, fetchFn: typeof fetch = fetch): Promise<FetchResult>`
  - `credentials: "omit"`, 15 s timeout via `AbortSignal.timeout(15000)`.
  - `content-type` contains `application/pdf` or URL ends `.pdf` → `{ ok: true, kind: "pdf", base64 }` (no newlines in base64).
  - Otherwise `{ ok: true, kind: "html", html: await res.text() }`.
  - Non-2xx, network error or timeout → `{ ok: false, message }` (message names the status or error).

- [ ] **Step 1: Write the failing tests** with a stubbed `fetchFn`:
  ```ts
  test("returns html for text/html")
  test("returns base64 for application/pdf")   // bytes [0x25,0x50,0x44,0x46] → "JVBERg=="
  test("404 → ok:false, message includes 404")
  test("network error → ok:false")
  ```
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: fetch terms documents in background`.

---

### Task 5: Analysis with Claude, plus cache

**Files:**
- Create: `src/background/analyze.ts`, `src/background/cache.ts`
- Test: `tests/background/analyze.test.ts`, `tests/background/cache.test.ts`

**Interfaces:**
- Consumes: `TermsDoc`, `AnalysisResult`, `Finding` from Task 1.
- Produces:
  ```ts
  export const MODEL = "claude-opus-5-5";
  export const FindingsSchema: z.ZodType<{ findings: Finding[] }>;
  export const SYSTEM_PROMPT: string;
  export function buildContent(docs: TermsDoc[]): Anthropic.Beta.BetaContentBlockParam[];
  export async function analyzeDocs(client: Anthropic, docs: TermsDoc[]): Promise<AnalysisResult>;
  // cache.ts
  export async function cacheKey(docs: TermsDoc[]): Promise<string>;   // SHA-256 hex over url + text/base64 of each doc, in order
  export async function getCached(key: string): Promise<AnalysisResult | null>;
  export async function setCached(key: string, r: AnalysisResult): Promise<void>; // only status "ok" is stored; storage key `cache:<hash>`
  ```
- Request: `client.beta.messages.parse({ model: MODEL, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium", format: zodOutputFormat(FindingsSchema) }, system: SYSTEM_PROMPT, messages: [{ role: "user", content: buildContent(docs) }] })`. If the SDK's types reject this combination, follow the compiler and the SDK's own docs; keep the behaviour.
- `buildContent`: each text doc becomes a text block `Document <n> (<url>):\n<text>`; each pdf doc becomes `{ type: "document", source: { type: "base64", media_type: "application/pdf", data } }` preceded by a text block naming its URL; ends with the instruction text block.
- `SYSTEM_PROMPT` must say, in substance:
  - You review terms for a consumer about to accept them. Extract only clauses that can make the user pay money or lose a deposit: penalties/fines/liquidated damages; liability for loss, theft or damage, deductibles, fixed charges; auto-renewal, minimum terms, notice periods; cancellation or termination fees; other surprise fees (admin fees, unilateral price changes, chargeback penalties).
  - `trigger`: when it applies, plain English, from the user's point of view ("If you can't deliver a ticket you sold"). `cost`: the amount or formula as stated ("up to 300% of the ticket price", "€500", "charged monthly until you cancel").
  - Severity: **high** = large or open-ended cost the user could plausibly trigger (multiples of price, fixed charges for theft/loss, renewals that are hard to cancel); **medium** = notable but bounded; **low** = routine/standard (VAT, normal late fees). Do not include clauses with no money consequence. Prefer fewer, accurate items.
  - `quote`: the exact sentence in the original language. Output English for everything else.
- Error mapping (most specific first): `Anthropic.AuthenticationError` → `bad_key`; `Anthropic.RateLimitError` → `rate_limited`; other `Anthropic.APIError`/`APIConnectionError` → `api_error`; `stop_reason === "refusal"` → `refusal`; `stop_reason === "max_tokens"` → `truncated`; `parsed_output` null → `api_error`. Findings are returned via `sortFindings`.

- [ ] **Step 1: Write the failing tests** (`analyzeDocs` gets a fake client object whose `beta.messages.parse` is a `vi.fn`):
  ```ts
  test("returns sorted findings on success")             // parse resolves { stop_reason: "end_turn", parsed_output: { findings: [low, high] } } → status ok, [high, low]
  test("sends model, effort, fallbacks and both docs")    // inspect call args: model "claude-opus-5-5", output_config.effort "medium", fallbacks "default", content has a text block containing "https://a.example/terms" and a document block
  test("maps failures", ...) // table: AuthenticationError→bad_key, RateLimitError→rate_limited, APIConnectionError→api_error, refusal→refusal, max_tokens→truncated, parsed_output null→api_error; all status "error" with non-empty message
  // cache.test.ts with an in-memory chrome.storage.local stub:
  test("cacheKey is stable and changes when text changes")
  test("setCached stores ok results, ignores errors")
  ```
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: analyse terms with Claude and cache results`.

---

### Task 6: Warning panel

**Files:**
- Create: `src/content/panel.ts`
- Test: `tests/content/panel.test.ts`

**Interfaces:**
- Consumes: `AnalysisResult`, `sortFindings`, `summarize`.
- Produces:
  ```ts
  export type PanelState = { kind: "checking"; host: string } | { kind: "result"; host: string; result: AnalysisResult } | { kind: "needs_key"; host: string };
  export function mountPanel(doc: Document): { render(state: PanelState): void; remove(): void };
  ```
  A fixed-position host element (bottom-right, `z-index: 2147483647`) with an **open** shadow root so tests can query it, and all styles inside the shadow. Layout matches the sketch in the spec: header "T&C check — <host>" with ✕; summary "⚠ N serious, M minor" (serious = high + medium); one item per high/medium finding: bold `trigger`, then `→ cost`, then a `<details>` "show original text" holding `quote`; low items collapsed under "▸ N minor item(s)". Error: "Couldn't check these terms", then the message, then "Open terms" links to `docUrls`. Needs-key: "Add your API key to check these terms" with a button calling `chrome.runtime.openOptionsPage()`. Checking: "Checking terms…". ✕ calls `remove()`.

- [ ] **Step 1: Write the failing tests** (jsdom document):
  ```ts
  test("renders serious items with trigger, cost and quote")  // 1 high, 1 medium, 2 low → summary "2 serious, 2 minor"; text includes trigger + "→ up to 300% of the ticket price"; quote inside <details>
  test("renders error with reason message and terms links")
  test("close button removes the host element")
  test("checking and needs_key states render their copy")
  ```
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: warning panel`.

---

### Task 7: Wiring — orchestrator, background router, badge, options, popup

**Files:**
- Create: `src/content/orchestrator.ts`, `src/content/index.ts`, `src/background/index.ts`, `src/options/options.html`, `src/options/options.ts`, `src/popup/popup.html`, `src/popup/popup.ts`
- Test: `tests/content/orchestrator.test.ts`, `tests/e2e/extension.spec.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  ```ts
  export class Orchestrator {
    constructor(deps: { doc: Document; pageUrl: string; send: (m: Msg) => Promise<unknown>; panel: { render(s: PanelState): void; remove(): void } });
    scan(): Promise<void>;          // detect; if high and link set not seen before → run(urls)
    checkThisPage(): Promise<void>; // uses htmlToText(doc.documentElement.outerHTML, pageUrl) as the single doc
  }
  ```
  `run`: render `checking`; for each URL `send({type:"fetchDoc"})`; html → `htmlToText` (unreadable → error result `unreadable`, message "Couldn't read the terms automatically — open them and press Check this page"); fetch failure → error `fetch_failed`; if every doc failed, report the first error to the background via `send({ type: "error", result })` so the badge/popup update; otherwise `send({type:"analyze", docs})` with the docs that worked. Then: result `no_key` → render `needs_key`; `shouldShowPanel(result)` → render result; else `remove()`. The "seen" set is the sorted, joined URL list.
- `src/content/index.ts`: create the Orchestrator lazily (panel mounted on first render), call `scan()` at start and on `MutationObserver` (childList+subtree) debounced 500 ms; listen for `checkThisPage`.
- `src/background/index.ts`: router for `fetchDoc` → `fetchDoc`; `analyze` → read `apiKey` (missing → error `no_key`), `cacheKey`/`getCached`, else `analyzeDocs(new Anthropic({ apiKey, dangerouslyAllowBrowser: true, baseURL: <storage "apiBaseUrl" if set, else default> }), docs)` then `setCached`; `error` → record it; store the last result per tab in memory for `getTabResult`. Badge per tab: high count > 0 → that number, red `#C62828`; ok with none → "✓", green `#2E7D32`; error → "!", grey `#616161`. Return `true` from `onMessage` for async replies.
- Options page: password input for the key, Save, and "Test key", which makes a 1-token request to `MODEL` and shows "Key works" or the error message.
- Popup: shows the stored result for the active tab (same copy as the panel, no styling requirements) and a "Check this page" button that sends `checkThisPage` to the tab.

- [ ] **Step 1: Write the failing orchestrator tests** (fake `send`, fake panel recording `render` calls):
  ```ts
  test("analyses same links once")            // scan() twice on the same doc → exactly one "analyze" message
  test("unreadable page yields error, not ok") // fetchDoc returns html "<div id=root></div>" → panel rendered with result.status "error", reason "unreadable"
  test("no findings above low → panel removed")
  test("no_key result → needs_key state")
  test("checkThisPage sends current page text")
  ```
- [ ] **Step 2:** FAIL. **Step 3:** Implement the orchestrator, entries, options and popup. **Step 4:** Unit tests PASS; `npm run build` succeeds.
- [ ] **Step 5: End-to-end test.** `tests/e2e/extension.spec.ts`: start a local HTTP server serving `tests/fixtures/pages/signup-checkbox.html` and its terms page, plus a fake Messages API at `/v1/messages` that returns a canned structured response with one high finding. `chromium.launchPersistentContext` with `--disable-extensions-except=dist --load-extension=dist` (headless new mode). Set `apiKey` and `apiBaseUrl` through the service worker (`context.serviceWorkers()[0].evaluate`). Open the sign-up page and assert that the panel's shadow root shows the finding's trigger within 10 s.
  Run: `npm run test:e2e` → PASS.
- [ ] **Step 6:** Commit `feat: wire detection, analysis, badge, options and popup`.

---

### Task 8: Opt-in live check against synthetic T&Cs

**Files:**
- Create: `tests/fixtures/terms/tickets-en.txt`, `bike-rental-nl.txt`, `streaming-subscription-en.txt`, `clean-en.txt`
- Create: `tests/live/analyze.live.test.ts`; `npm run test:live` runs only this folder, and it is skipped unless `ANTHROPIC_API_KEY` is set

Fixture content (each ~800–1500 words of ordinary terms with the trap buried mid-document):
- tickets-en: seller who fails to deliver a sold ticket pays up to 300% of the ticket price; listings stay live until removed.
- bike-rental-nl (Dutch): customer pays €500 if the bike is stolen, plus a monthly subscription that renews automatically with 1 month notice.
- streaming-subscription-en: free trial converts to annual plan, auto-renews, early cancellation fee of remaining months.
- clean-en: a free notes app; no fees, no penalties.

- [ ] **Step 1:** Write the tests:
  ```ts
  test("tickets: a high finding whose cost mentions 300%")
  test("bike: a high finding mentioning 500 with category liability_loss_damage, and an auto_renewal finding")
  test("subscription: an auto_renewal finding and a cancellation_fee finding")
  test("clean: no high or medium findings")
  ```
- [ ] **Step 2:** If `ANTHROPIC_API_KEY` is available, run `npm run test:live` and record the results in the commit message; otherwise note it was not run.
- [ ] **Step 3:** Add `README.md`: what it does, `npm install && npm run build`, load `dist/` via chrome://extensions → Developer mode → Load unpacked, add the key in Options, cost note, Safari note from the spec.
- [ ] **Step 4:** Commit `test: live analysis checks and README`.
