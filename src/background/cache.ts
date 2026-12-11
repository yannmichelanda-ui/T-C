import type { AnalysisResult, TermsDoc } from "../shared/types";

export async function cacheKey(docs: TermsDoc[], model: string): Promise<string> {
  // Keyed by content only: the same terms behind a different URL (tracking query, session id) hit the cache.
  const payload = JSON.stringify([model, docs.map((d) => (d.kind === "pdf" ? ["pdf", d.base64] : ["text", d.text]))]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getCached(key: string): Promise<AnalysisResult | null> {
  const k = `cache:${key}`;
  const got = await chrome.storage.local.get(k);
  return (got[k] as AnalysisResult | undefined) ?? null;
}

export async function setCached(key: string, result: AnalysisResult): Promise<void> {
  if (result.status !== "ok") return;
  await chrome.storage.local.set({ [`cache:${key}`]: result });
}
