import { sortFindings } from "../shared/findings";
import type { AnalysisResult, Finding, TermsDoc } from "../shared/types";

export const HOST = "com.tcwarner.helper";

type Send = (host: string, message: object) => Promise<unknown>;
const defaultSend: Send = (host, message) => chrome.runtime.sendNativeMessage(host, message);

export async function analyzeViaHelper(
  docs: TermsDoc[],
  model: string | null,
  send: Send = defaultSend,
): Promise<AnalysisResult> {
  return callHelper({ type: "analyze", docs, model }, docs.map((d) => d.url), send);
}

export async function pingHelper(send: Send = defaultSend): Promise<AnalysisResult> {
  return callHelper({ type: "ping" }, [], send);
}

async function callHelper(message: object, docUrls: string[], send: Send): Promise<AnalysisResult> {
  let reply: unknown;
  try {
    reply = await send(HOST, message);
  } catch (e) {
    const text = String((e as Error)?.message ?? e);
    if (/not found|forbidden/i.test(text)) {
      return { status: "error", reason: "no_helper", message: "The helper isn't installed yet.", docUrls };
    }
    return { status: "error", reason: "claude_error", message: `The helper stopped unexpectedly: ${text}`, docUrls };
  }
  const r = reply as { status?: string; findings?: unknown; reason?: string; message?: string } | null;
  if (r?.status === "ok" && Array.isArray(r.findings)) {
    return { status: "ok", findings: sortFindings(r.findings as Finding[]), docUrls };
  }
  if (r?.status === "error" && typeof r.reason === "string") {
    return { status: "error", reason: r.reason as never, message: String(r.message ?? ""), docUrls };
  }
  return { status: "error", reason: "bad_output", message: "The helper's answer couldn't be read.", docUrls };
}
