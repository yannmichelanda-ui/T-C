import type { AnalysisResult, Finding, Severity } from "./types";

const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function sortFindings(findings: Finding[]): Finding[] {
  return findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => RANK[a.f.severity] - RANK[b.f.severity] || a.i - b.i)
    .map(({ f }) => f);
}

export function summarize(findings: Finding[]): { high: number; medium: number; low: number } {
  const counts = { high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

export function shouldShowPanel(result: AnalysisResult): boolean {
  if (result.status === "error") return true;
  return (result.unreadUrls?.length ?? 0) > 0 || result.findings.some((f) => f.severity !== "low");
}
