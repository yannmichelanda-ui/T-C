import { cacheKey, getCached, setCached } from "./cache";
import type { AnalysisResult, FetchResult, Msg, TermsDoc } from "../shared/types";

export interface RouterDeps {
  fetchDoc(url: string): Promise<FetchResult>;
  analyze(docs: TermsDoc[], model: string | null): Promise<AnalysisResult>;
  ping(): Promise<AnalysisResult>;
  getModel(): Promise<string | null>;
  setBadge(tabId: number, text: string, color: string): void;
}

export function badgeFor(result: AnalysisResult): { text: string; color: string } {
  if (result.status === "error") return { text: "!", color: "#616161" };
  const high = result.findings.filter((f) => f.severity === "high").length;
  return high > 0 ? { text: String(high), color: "#C62828" } : { text: "✓", color: "#2E7D32" };
}

export function createRouter(deps: RouterDeps) {
  const byTab = new Map<number, AnalysisResult>();

  function remember(tabId: number | undefined, result: AnalysisResult) {
    if (tabId === undefined) return;
    byTab.set(tabId, result);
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
        let result = await getCached(key);
        if (!result) {
          result = await deps.analyze(msg.docs, model);
          await setCached(key, result);
        }
        remember(tabId, result);
        return result;
      }
      case "report":
        remember(tabId, msg.result);
        return null;
      case "getTabResult":
        return byTab.get(msg.tabId) ?? null;
      case "testHelper":
        return deps.ping();
      default:
        return null;
    }
  };
}
