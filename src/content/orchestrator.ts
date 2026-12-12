import { detectTermsPrompt, findTermsLinks, looksLikeTermsPage } from "./detect";
import { htmlToText } from "./htmlToText";
import type { PanelState } from "./panel";
import { shouldShowPanel } from "../shared/findings";
import type { AnalysisResult, FetchResult, Msg, TermsDoc } from "../shared/types";

const UNREADABLE = "Couldn't read the terms automatically — open them and press Check this page.";
const BROKEN = "Something went wrong talking to the extension. Reload the page and try again.";
/** Automatic checks per page load; protects the user's Claude usage from pages that keep changing links. */
export const MAX_AUTO_ANALYSES = 3;

export interface OrchestratorDeps {
  doc: Document;
  pageUrl: string;
  send: (m: Msg) => Promise<unknown>;
  panel: { render(s: PanelState): void; remove(): void };
}

export class Orchestrator {
  private seen = new Set<string>();
  private autoRuns = 0;
  private running = false;
  private rescanRequested = false;

  constructor(private deps: OrchestratorDeps) {}

  private get host(): string {
    try {
      return new URL(this.deps.pageUrl).hostname;
    } catch {
      return "this page";
    }
  }

  async scan(): Promise<void> {
    if (this.running) {
      this.rescanRequested = true;
      return;
    }
    if (this.autoRuns >= MAX_AUTO_ANALYSES) return;
    const d = detectTermsPrompt(this.deps.doc, this.deps.pageUrl);
    if (!d || d.confidence !== "high") return;
    const key = [...d.termsUrls].sort().join("\n");
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.autoRuns++;
    this.running = true;
    try {
      await this.guarded(() => this.run(d.termsUrls), d.termsUrls);
    } finally {
      this.running = false;
    }
    if (this.rescanRequested) {
      this.rescanRequested = false;
      await this.scan();
    }
  }

  /**
   * Manual check. On a terms page, checks the page itself; on any other page that links to terms
   * (a home page footer, a sign-up form), checks those linked documents; otherwise the page text.
   */
  async checkThisPage(): Promise<void> {
    const url = this.deps.pageUrl;
    const here = url.split("#")[0];
    const links = looksLikeTermsPage(this.deps.doc, url)
      ? []
      : findTermsLinks(this.deps.doc, url).filter((u) => u !== here);
    if (links.length) {
      await this.guarded(() => this.run(links, true), links);
      return;
    }
    await this.guarded(async () => {
      this.deps.panel.render({ kind: "checking", host: this.host });
      const t = htmlToText(this.deps.doc.documentElement.outerHTML, url);
      if (!t.ok) {
        const result: AnalysisResult = { status: "error", reason: "unreadable", message: UNREADABLE, docUrls: [url] };
        await this.deps.send({ type: "report", result });
        this.deps.panel.render({ kind: "result", host: this.host, result, docs: [] });
        return;
      }
      const docs: TermsDoc[] = [{ url, kind: "text", text: t.text }];
      const result = (await this.deps.send({ type: "analyze", docs })) as AnalysisResult;
      this.deps.panel.render({ kind: "result", host: this.host, result, docs });
    }, [url]);
  }

  /** Any messaging failure (e.g. the extension was reloaded) ends in a visible error, never a stuck panel. */
  private async guarded(work: () => Promise<void>, docUrls: string[]): Promise<void> {
    try {
      await work();
    } catch {
      const result: AnalysisResult = { status: "error", reason: "claude_error", message: BROKEN, docUrls };
      this.deps.panel.render({ kind: "result", host: this.host, result, docs: [] });
    }
  }

  private async run(urls: string[], manual = false): Promise<void> {
    this.deps.panel.render({ kind: "checking", host: this.host });
    const docs: TermsDoc[] = [];
    const unreadUrls: string[] = [];
    let firstError: AnalysisResult | null = null;
    for (const url of urls) {
      const f = (await this.deps.send({ type: "fetchDoc", url })) as FetchResult;
      if (!f.ok) {
        unreadUrls.push(url);
        firstError ??= { status: "error", reason: "fetch_failed", message: f.message, docUrls: urls };
      } else if (f.kind === "pdf") {
        docs.push({ url, kind: "pdf", base64: f.base64 });
      } else {
        const t = htmlToText(f.html, url);
        if (t.ok) docs.push({ url, kind: "text", text: t.text });
        else {
          unreadUrls.push(url);
          firstError ??= { status: "error", reason: "unreadable", message: UNREADABLE, docUrls: urls };
        }
      }
    }
    let result: AnalysisResult;
    if (docs.length === 0) {
      result = firstError!;
      await this.deps.send({ type: "report", result });
    } else {
      result = (await this.deps.send({ type: "analyze", docs })) as AnalysisResult;
      if (result.status === "ok" && unreadUrls.length) {
        // Some documents couldn't be read: say so, so a clean result for the others isn't taken as an all-clear.
        result = { ...result, unreadUrls };
        await this.deps.send({ type: "report", result });
      }
    }
    if (manual || shouldShowPanel(result)) this.deps.panel.render({ kind: "result", host: this.host, result, docs });
    else this.deps.panel.remove();
  }
}
