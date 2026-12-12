import { buildFallbackText } from "../shared/fallbackPrompt";
import { sortFindings, summarize } from "../shared/findings";
import type { AnalysisResult, Finding, TermsDoc } from "../shared/types";

export type PanelState =
  | { kind: "checking"; host: string }
  | { kind: "result"; host: string; result: AnalysisResult; docs: TermsDoc[] };

export interface PanelActions {
  copyForClaude(text: string): Promise<void>;
  openUrl(url: string): void;
}

const CLAUDE_URL = "https://claude.ai/new";

const STYLE = `
:host { all: initial; }
.panel { position: fixed; right: 16px; bottom: 16px; width: 360px; max-height: 70vh; overflow: auto;
  background: #fff; color: #1a1a1a; border: 1px solid #d0d0d0; border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0,0,0,.18); font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  padding: 12px 14px; box-sizing: border-box; }
.head { display: flex; justify-content: space-between; align-items: center; font-weight: 600; margin-bottom: 6px; }
.close { border: 0; background: none; font-size: 16px; cursor: pointer; color: #555; padding: 2px 6px; }
.summary { color: #b71c1c; font-weight: 600; margin: 4px 0 8px; }
.item { padding: 8px 0; border-top: 1px solid #eee; }
.item.high .trigger::before { content: "● "; color: #c62828; }
.item.medium .trigger::before { content: "● "; color: #ef6c00; }
.item.low .trigger::before { content: "● "; color: #9e9e9e; }
.trigger { font-weight: 600; }
.cost { margin-top: 2px; }
details { margin-top: 4px; color: #444; }
summary { cursor: pointer; color: #555; }
.quote { font-style: italic; margin-top: 4px; }
.muted { color: #555; }
.checked { color: #777; font-size: 12px; margin-top: 10px; border-top: 1px solid #eee; padding-top: 6px; word-break: break-all; }
.error { font-weight: 600; color: #b71c1c; }
button.action { margin-top: 10px; padding: 6px 10px; border: 1px solid #888; border-radius: 6px; background: #f5f5f5; cursor: pointer; font: inherit; }
code { background: #f1f1f1; padding: 1px 4px; border-radius: 4px; font-size: 12px; }
a { color: #1565c0; display: block; margin-top: 4px; }
`;

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document, tag: K, text?: string, cls?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function findingItem(doc: Document, f: Finding): HTMLElement {
  const item = el(doc, "div", undefined, `item ${f.severity}`);
  item.append(el(doc, "div", f.trigger, "trigger"), el(doc, "div", `→ ${f.cost}`, "cost"));
  const details = el(doc, "details");
  details.append(el(doc, "summary", "show original text"), el(doc, "div", f.quote, "quote"));
  item.append(details);
  return item;
}

export function mountPanel(doc: Document, actions: PanelActions): { render(s: PanelState): void; remove(): void } {
  let hostEl: HTMLElement | null = null;
  let root: ShadowRoot | null = null;

  function remove() {
    hostEl?.remove();
    hostEl = null;
    root = null;
  }

  function container(siteHost: string): HTMLElement {
    if (!hostEl || !hostEl.isConnected) {
      hostEl = doc.createElement("div");
      hostEl.setAttribute("data-tc-warner", "");
      root = hostEl.attachShadow({ mode: "open" });
      (doc.body ?? doc.documentElement).appendChild(hostEl);
    }
    root!.replaceChildren();
    root!.append(el(doc, "style", STYLE));
    const panel = el(doc, "div", undefined, "panel");
    const head = el(doc, "div", undefined, "head");
    const close = el(doc, "button", "✕", "close");
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", remove);
    head.append(el(doc, "span", `T&C check — ${siteHost}`), close);
    panel.append(head);
    root!.append(panel);
    return panel;
  }

  function openLinks(panel: HTMLElement, urls: string[]) {
    for (const url of urls) {
      const a = el(doc, "a", "Open terms");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      panel.append(a);
    }
  }

  function checkedLine(docs: TermsDoc[]): HTMLElement | null {
    if (!docs.length) return null;
    const parts = docs.map((d) => {
      let label = d.url;
      try {
        const u = new URL(d.url);
        label = (u.host + u.pathname).replace(/\/$/, "");
      } catch {
        /* keep raw */
      }
      if (d.kind === "pdf") return `${label} (PDF)`;
      const words = d.text.split(/\s+/).filter(Boolean).length;
      return `${label} (${words.toLocaleString("en-US")} words)`;
    });
    return el(doc, "div", `Checked: ${parts.join(", ")}`, "checked");
  }

  function renderOk(panel: HTMLElement, findings: Finding[], unreadUrls: string[]) {
    const sorted = sortFindings(findings);
    const c = summarize(sorted);
    const serious = c.high + c.medium;
    if (serious) panel.append(el(doc, "div", `⚠ ${serious} serious, ${c.low} minor`, "summary"));
    else if (!unreadUrls.length) panel.append(el(doc, "div", "✓ No money traps found", "muted"));
    if (unreadUrls.length) {
      const n = unreadUrls.length;
      panel.append(el(doc, "div",
        `Couldn't read ${n} of the linked document${n === 1 ? "" : "s"} — check ${n === 1 ? "it" : "them"} yourself, or open ${n === 1 ? "it" : "them"} and press Check this page:`,
        "error"));
      openLinks(panel, unreadUrls);
    }
    for (const f of sorted.filter((x) => x.severity !== "low")) panel.append(findingItem(doc, f));
    const lows = sorted.filter((x) => x.severity === "low");
    if (lows.length) {
      const more = el(doc, "details");
      more.append(el(doc, "summary", `${lows.length} minor item${lows.length === 1 ? "" : "s"}`));
      for (const f of lows) more.append(findingItem(doc, f));
      panel.append(more);
    }
  }

  function renderError(panel: HTMLElement, result: Extract<AnalysisResult, { status: "error" }>, docs: TermsDoc[]) {
    panel.append(el(doc, "div", "Couldn't check these terms", "error"), el(doc, "div", result.message, "muted"));
    if (result.reason === "no_helper") {
      const p = el(doc, "div", "One-time setup: in Terminal, run ", "muted");
      p.append(el(doc, "code", "./helper/install.sh"), doc.createTextNode(" from the T-C folder you downloaded."));
      panel.append(p);
    }
    if (result.reason === "unreadable" || result.reason === "fetch_failed") {
      openLinks(panel, result.docUrls);
    }
    if (docs.length) {
      const btn = el(doc, "button", "Check with Claude", "action");
      btn.addEventListener("click", async () => {
        await actions.copyForClaude(buildFallbackText(docs));
        actions.openUrl(CLAUDE_URL);
        btn.replaceWith(el(doc, "div", "Copied — paste it into Claude", "muted"));
      });
      panel.append(btn);
    }
  }

  function render(state: PanelState) {
    const panel = container(state.host);
    if (state.kind === "checking") {
      panel.append(el(doc, "div", "Checking terms…", "muted"));
      return;
    }
    if (state.result.status === "ok") {
      renderOk(panel, state.result.findings, state.result.unreadUrls ?? []);
      const checked = checkedLine(state.docs);
      if (checked) panel.append(checked);
    }
    else renderError(panel, state.result, state.docs);
  }

  return { render, remove };
}
