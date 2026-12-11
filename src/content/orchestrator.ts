import { detectTermsPrompt } from "./detect";
import { htmlToText } from "./htmlToText";
import type { PanelState } from "./panel";
import { shouldShowPanel } from "../shared/findings";
import type { AnalysisResult, FetchResult, Msg, TermsDoc } from "../shared/types";

const UNREADABLE = "Couldn't read the terms automatically — open them and press Check this page.";

export interface OrchestratorDeps {
  doc: Document;
  pageUrl: string;
  send: (m: Msg) => Promise<unknown>;
  panel: { render(s: PanelState): void; remove(): void };
}

export class Orchestrator {
  private seen = new Set<string>();

  constructor(private deps: OrchestratorDeps) {}

  private get host(): string {
    try {
      return new URL(this.deps.pageUrl).hostname;
    } catch {
      return "this page";
    }
  }

  async scan(): Promise<void> {
    const d = detectTermsPrompt(this.deps.doc, this.deps.pageUrl);
    if (!d || d.confidence !== "high") return;
    const key = [...d.termsUrls].sort().join("\n");
    if (this.seen.has(key)) return;
    this.seen.add(key);
    await this.run(d.termsUrls);
  }

  async checkThisPage(): Promise<void> {
    const url = this.deps.pageUrl;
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
  }

  private async run(urls: string[]): Promise<void> {
    this.deps.panel.render({ kind: "checking", host: this.host });
    const docs: TermsDoc[] = [];
    let firstError: AnalysisResult | null = null;
    for (const url of urls) {
      const f = (await this.deps.send({ type: "fetchDoc", url })) as FetchResult;
      if (!f.ok) {
        firstError ??= { status: "error", reason: "fetch_failed", message: f.message, docUrls: urls };
      } else if (f.kind === "pdf") {
        docs.push({ url, kind: "pdf", base64: f.base64 });
      } else {
        const t = htmlToText(f.html, url);
        if (t.ok) docs.push({ url, kind: "text", text: t.text });
        else firstError ??= { status: "error", reason: "unreadable", message: UNREADABLE, docUrls: urls };
      }
    }
    let result: AnalysisResult;
    if (docs.length === 0) {
      result = firstError!;
      await this.deps.send({ type: "report", result });
    } else {
      result = (await this.deps.send({ type: "analyze", docs })) as AnalysisResult;
    }
    if (shouldShowPanel(result)) this.deps.panel.render({ kind: "result", host: this.host, result, docs });
    else this.deps.panel.remove();
  }
}
