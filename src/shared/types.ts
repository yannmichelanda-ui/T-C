export type Severity = "high" | "medium" | "low";
export type Category =
  | "penalty"
  | "liability_loss_damage"
  | "auto_renewal"
  | "cancellation_fee"
  | "other_fee";

export interface Finding {
  category: Category;
  trigger: string;
  cost: string;
  severity: Severity;
  quote: string;
}

export type ErrorReason =
  | "no_helper"
  | "claude_missing"
  | "not_logged_in"
  | "usage_limit"
  | "timeout"
  | "bad_output"
  | "claude_error"
  | "fetch_failed"
  | "unreadable";

export type AnalysisResult =
  | { status: "ok"; findings: Finding[]; docUrls: string[]; unreadUrls?: string[] }
  | { status: "error"; reason: ErrorReason; message: string; docUrls: string[] };

export type TermsDoc =
  | { url: string; kind: "text"; text: string }
  | { url: string; kind: "pdf"; base64: string };

export type FetchResult =
  | { ok: true; kind: "html"; html: string }
  | { ok: true; kind: "pdf"; base64: string }
  | { ok: false; message: string };

export type Msg =
  | { type: "fetchDoc"; url: string }
  | { type: "analyze"; docs: TermsDoc[] }
  | { type: "report"; result: AnalysisResult }
  | { type: "getTabResult"; tabId: number }
  | { type: "testHelper" }
  | { type: "checkThisPage" };
