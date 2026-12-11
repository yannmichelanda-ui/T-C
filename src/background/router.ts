import { cacheKey, getCached, setCached } from "./cache";
import type { AnalysisResult, FetchResult, Msg, TermsDoc } from "../shared/types";

export interface RouterDeps {
  fetchDoc(url: string): Promise<FetchResult>;
  analyze(docs: TermsDoc[], model: string | null): Promise<AnalysisResult>;
  ping(): Promise<AnalysisResult>;
  getModel(): Promise<string | null>;
  setBadge(tabId: number, text: string, color: string): void;
  tabs: {
    get(tabId: number): Promise<AnalysisResult | null>;
    set(tabId: number, result: AnalysisResult): Promise<void>;
  };
}

export function badgeFor(result: AnalysisResult): { text: string; color: string } {
  if (result.status === "error") return { text: "!", color: "#616161" };
  const high = result.findings.filter((f) => f.severity === "high").length;
  if (high > 0) return { text: String(high), color: "#C62828" };
  if (result.unreadUrls?.length) return { text: "!", color: "#616161" };
  return { text: "✓", color: "#2E7D32" };
}

export function createRouter(deps: RouterDeps) {
  async function remember(tabId: number | undefined, result: AnalysisResult) {
    if (tabId === undefined) return;
    await deps.tabs.set(tabId, result);
    const b = badgeFor(result);
    deps.setBadge(tabId, b.text, b.color);
  }

  return async function route(msg: Msg, tabId: number | undefined): Promise<unknown> {
    switch (msg.type) {
      case "fetchDoc":
        return deps.fetchDoc(msg.url);
      case "analyze": {
        const model = (await deps.getModel()) || null;
        const key = await cacheKey(msg.docs, model ?? "");
        const docUrls = msg.docs.map((d) => d.url);
        const cached = await getCached(key);
        let result: AnalysisResult | null = cached ? { ...cached, docUrls } : null;
        if (!result) {
          result = await deps.analyze(msg.docs, model);
          await setCached(key, result);
        }
        await remember(tabId, result);
        return result;
      }
      case "report":
        await remember(tabId, msg.result);
        return null;
      case "getTabResult":
        return deps.tabs.get(msg.tabId);
      case "testHelper":
        return deps.ping();
      default:
        return null;
    }
  };
}
