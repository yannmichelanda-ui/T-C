// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Orchestrator } from "../../src/content/orchestrator";
import type { AnalysisResult, Msg } from "../../src/shared/types";

const SIGNUP = readFileSync("tests/fixtures/pages/signup-checkbox.html", "utf8");
const TERMS = readFileSync("tests/fixtures/pages/terms-page.html", "utf8");

function setup(opts: { termsHtml?: string; analyzeResult?: AnalysisResult } = {}) {
  document.documentElement.innerHTML = new DOMParser().parseFromString(SIGNUP, "text/html").documentElement.innerHTML;
  const sent: Msg[] = [];
  const send = vi.fn(async (m: Msg) => {
    sent.push(m);
    if (m.type === "fetchDoc") return { ok: true, kind: "html", html: opts.termsHtml ?? TERMS };
    if (m.type === "analyze") return opts.analyzeResult ?? { status: "ok", findings: [{ category: "penalty", trigger: "t", cost: "c", severity: "high", quote: "q" }], docUrls: [] };
    return undefined;
  });
  const panel = { render: vi.fn(), remove: vi.fn() };
  const orch = new Orchestrator({ doc: document, pageUrl: "https://tickets.example/signup", send, panel });
  return { orch, sent, panel };
}

beforeEach(() => { document.documentElement.innerHTML = ""; });

describe("Orchestrator", () => {
  test("analyses same links once", async () => {
    const { orch, sent, panel } = setup();
    await orch.scan();
    await orch.scan();
    expect(sent.filter((m) => m.type === "analyze")).toHaveLength(1);
    expect(sent.find((m) => m.type === "fetchDoc")).toEqual({ type: "fetchDoc", url: "https://tickets.example/terms" });
    expect(panel.render.mock.calls[0][0]).toEqual({ kind: "checking", host: "tickets.example" });
    expect(panel.render.mock.calls.at(-1)![0].kind).toBe("result");
  });

  test("unreadable page yields error", async () => {
    const { orch, sent, panel } = setup({ termsHtml: '<div id="root"></div>' });
    await orch.scan();
    const last = panel.render.mock.calls.at(-1)![0];
    expect(last.result).toMatchObject({ status: "error", reason: "unreadable", docUrls: ["https://tickets.example/terms"] });
    expect(sent.some((m) => m.type === "report")).toBe(true);
    expect(sent.some((m) => m.type === "analyze")).toBe(false);
  });

  test("only low findings → panel removed", async () => {
    const { orch, panel } = setup({ analyzeResult: { status: "ok", findings: [{ category: "other_fee", trigger: "t", cost: "c", severity: "low", quote: "q" }], docUrls: [] } });
    await orch.scan();
    expect(panel.remove).toHaveBeenCalled();
  });

  test("checkThisPage sends current page text and always shows the result", async () => {
    const { orch, sent, panel } = setup({ analyzeResult: { status: "ok", findings: [], docUrls: [] } });
    document.body.innerHTML = new DOMParser().parseFromString(TERMS, "text/html").body.innerHTML;
    await orch.checkThisPage();
    const analyze = sent.find((m) => m.type === "analyze") as Extract<Msg, { type: "analyze" }>;
    expect(analyze.docs[0]).toMatchObject({ url: "https://tickets.example/signup", kind: "text" });
    expect((analyze.docs[0] as { text: string }).text).toContain("300% of the ticket price");
    expect(panel.render.mock.calls.at(-1)![0].kind).toBe("result");
  });
});
