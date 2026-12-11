import type { TermsDoc } from "./types";

const QUESTION = `I'm about to accept the terms and conditions below. List every clause that could cost me money: \
penalties, charges for loss, theft or damage, automatic renewals, cancellation fees and any other fees. \
For each one, tell me when it applies, how much it costs, how serious it is (high, medium or low), \
and quote the original sentence. Answer in English.`;

export function buildFallbackText(docs: TermsDoc[]): string {
  const parts = [QUESTION];
  for (const d of docs) {
    if (d.kind === "pdf") parts.push(`--- ${d.url} (a PDF: open this link and attach the file) ---`);
    else parts.push(`--- ${d.url} ---\n${d.text}`);
  }
  return parts.join("\n\n");
}
