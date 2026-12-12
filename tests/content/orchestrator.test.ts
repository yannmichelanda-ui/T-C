// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Orchestrator } from "../../src/content/orchestrator";
import type { AnalysisResult, Msg } from "../../src/shared/types";

const SIGNUP = readFileSync("tests/fixtures/pages/signup-checkbox.html", "utf8");
const TERMS = readFileSync("tests/fixtures/pages/terms-page.html", "utf8");

function setup(opts: { termsHtml?: string; analyzeResult?: AnalysisResult; page?: string; fetchHtml?: (url: string) => string; reject?: boolean } = {}) {
  document.documentElement.innerHTML = new DOMParser().parseFromString(opts.page ?? SIGNUP, "text/html").documentElement.innerHTML;
  const sent: Msg[] = [];
  const send = vi.fn(async (m: Msg) => {
    sent.push(m);
    if (opts.reject) throw new Error("Extension context invalidated.");
    if (m.type === "fetchDoc") return { ok: true, kind: "html", html: opts.fetchHtml ? opts.fetchHtml(m.url) : (opts.termsHtml ?? TERMS) };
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

  test("partial failure is never an all-clear", async () => {
    const page = '<form><input type="password"><label><input type="checkbox"> I agree to the <a href="/terms">Terms</a> and <a href="/rental-terms">Rental Terms</a></label></form>';
    const { orch, sent, panel } = setup({
      page: `<body>${page}</body>`,
      fetchHtml: (url) => (url.endsWith("/rental-terms") ? '<div id="root"></div>' : TERMS),
      analyzeResult: { status: "ok", findings: [], docUrls: ["https://tickets.example/terms"] },
    });
    await orch.scan();
    expect(panel.remove).not.toHaveBeenCalled();
    const last = panel.render.mock.calls.at(-1)![0];
    expect(last.result).toMatchObject({ status: "ok", unreadUrls: ["https://tickets.example/rental-terms"] });
    const report = sent.find((m) => m.type === "report") as Extract<Msg, { type: "report" }>;
    expect(report.result).toMatchObject({ unreadUrls: ["https://tickets.example/rental-terms"] });
  });

  test("at most 3 automatic analyses per page", async () => {
    const { orch, sent } = setup();
    for (let i = 0; i < 5; i++) {
      document.body.innerHTML = `<form><input type="password"><label><input type="checkbox"> I agree to the <a href="/terms?v=${i}">Terms</a></label></form>`;
      await orch.scan();
    }
    expect(sent.filter((m) => m.type === "analyze")).toHaveLength(3);
  });

  test("one automatic analysis at a time; a scan during it re-runs afterwards", async () => {
    const { orch, sent } = setup();
    const first = orch.scan();
    document.body.innerHTML = '<form><input type="password"><label><input type="checkbox"> I agree to the <a href="/other-terms">Terms</a></label></form>';
    const second = orch.scan();
    await second;
    expect(sent.filter((m) => m.type === "fetchDoc")).toHaveLength(1);
    await first;
    await vi.waitFor(() => expect(sent.filter((m) => m.type === "analyze")).toHaveLength(2));
  });

  test("messaging failure shows an error instead of hanging", async () => {
    const { orch, panel } = setup({ reject: true });
    await orch.scan();
    const last = panel.render.mock.calls.at(-1)![0];
    expect(last.kind).toBe("result");
    expect(last.result).toMatchObject({ status: "error", reason: "claude_error" });
    expect(last.result.message).toMatch(/Reload the page/);
  });

  test("checkThisPage on a home page checks the linked terms, not the page", async () => {
    const { orch, sent, panel } = setup({
      page: '<body><main><h1>Deals</h1><p>Phones, laptops and more.</p></main><footer><a href="/help/user-agreement">User Agreement</a> <a href="/privacy">Privacy</a></footer></body>',
      analyzeResult: { status: "ok", findings: [], docUrls: [] },
    });
    await orch.checkThisPage();
    expect(sent.find((m) => m.type === "fetchDoc")).toEqual({ type: "fetchDoc", url: "https://tickets.example/help/user-agreement" });
    const analyze = sent.find((m) => m.type === "analyze") as Extract<Msg, { type: "analyze" }>;
    expect(analyze.docs[0].url).toBe("https://tickets.example/help/user-agreement");
    expect((analyze.docs[0] as { text: string }).text).toContain("300% of the ticket price");
    expect(panel.render.mock.calls.at(-1)![0].kind).toBe("result");
  });

  test("checkThisPage is not limited by the automatic-check cap", async () => {
    const { orch, sent } = setup();
    for (let i = 0; i < 4; i++) {
      document.body.innerHTML = `<form><input type="password"><label><input type="checkbox"> I agree to the <a href="/terms?v=${i}">Terms</a></label></form>`;
      await orch.scan();
    }
    await orch.checkThisPage();
    expect(sent.filter((m) => m.type === "analyze")).toHaveLength(4);
  });
});
