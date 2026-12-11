import type { AnalysisResult, TermsDoc } from "../shared/types";

export async function cacheKey(docs: TermsDoc[], model: string): Promise<string> {
  const payload = JSON.stringify([model, docs.map((d) => [d.url, d.kind === "pdf" ? d.base64 : d.text])]);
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
