import { beforeEach, describe, expect, test, vi } from "vitest";
import { cacheKey, getCached, setCached } from "../../src/background/cache";
import { analyzeViaHelper, HOST } from "../../src/background/helperClient";
import { badgeFor, createRouter } from "../../src/background/router";
import type { AnalysisResult, Finding, Severity, TermsDoc } from "../../src/shared/types";

const f = (trigger: string, severity: Severity): Finding => ({ category: "penalty", trigger, cost: "c", severity, quote: "q" });
const docs: TermsDoc[] = [{ url: "https://t.example/terms", kind: "text", text: "Terms." }];

function stubStorage() {
  const data: Record<string, unknown> = {};
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: vi.fn(async (k: string) => (k in data ? { [k]: data[k] } : {})),
        set: vi.fn(async (o: Record<string, unknown>) => Object.assign(data, o)),
      },
    },
  };
  return data;
}

beforeEach(() => { stubStorage(); });

describe("helperClient", () => {
  test("missing host → no_helper", async () => {
    const send = vi.fn(async () => { throw new Error("Specified native messaging host not found."); });
    const r = await analyzeViaHelper(docs, null, send);
    expect(r).toMatchObject({ status: "error", reason: "no_helper", docUrls: ["https://t.example/terms"] });
    expect(send).toHaveBeenCalledWith(HOST, { type: "analyze", docs, model: null });
  });

  test("helper reply becomes sorted AnalysisResult with docUrls", async () => {
    const send = vi.fn(async () => ({ status: "ok", findings: [f("low", "low"), f("high", "high")] }));
    const r = await analyzeViaHelper(docs, "sonnet", send);
    expect(r).toEqual({ status: "ok", findings: [f("high", "high"), f("low", "low")], docUrls: ["https://t.example/terms"] });
  });

  test("helper error reply passes through", async () => {
    const send = vi.fn(async () => ({ status: "error", reason: "usage_limit", message: "limit" }));
    expect(await analyzeViaHelper(docs, null, send)).toEqual({ status: "error", reason: "usage_limit", message: "limit", docUrls: ["https://t.example/terms"] });
  });

  test("garbage reply → bad_output", async () => {
    const send = vi.fn(async () => ({ hello: 1 }));
    expect((await analyzeViaHelper(docs, null, send)).status).toBe("error");
  });
});

describe("cache", () => {
  test("cacheKey changes with text and with model", async () => {
    const a = await cacheKey(docs, "");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await cacheKey(docs, "")).toBe(a);
    expect(await cacheKey([{ ...docs[0], text: "Other." } as TermsDoc], "")).not.toBe(a);
    expect(await cacheKey(docs, "sonnet")).not.toBe(a);
    expect(await cacheKey([{ ...docs[0], url: "https://t.example/terms?session=9" } as TermsDoc], "")).toBe(a);
  });

  test("setCached stores ok results only", async () => {
    const ok: AnalysisResult = { status: "ok", findings: [], docUrls: [] };
    await setCached("k1", ok);
    await setCached("k2", { status: "error", reason: "timeout", message: "m", docUrls: [] });
    expect(await getCached("k1")).toEqual(ok);
    expect(await getCached("k2")).toBeNull();
  });
});

function memTabs() {
  const m = new Map<number, AnalysisResult>();
  return {
    get: vi.fn(async (id: number) => m.get(id) ?? null),
    set: vi.fn(async (id: number, r: AnalysisResult) => { m.set(id, r); }),
    clear: vi.fn(async (id: number) => { m.delete(id); }),
  };
}

describe("router", () => {
  function deps(analyzeResult: AnalysisResult) {
    return {
      fetchDoc: vi.fn(async () => ({ ok: true as const, kind: "html" as const, html: "<p>x</p>" })),
      analyze: vi.fn(async () => analyzeResult),
      ping: vi.fn(async () => ({ status: "ok" as const, findings: [], docUrls: [] })),
      getModel: vi.fn(async () => null),
      setBadge: vi.fn(),
      tabs: memTabs(),
    };
  }

  test("cache hit skips the helper; error results are not cached", async () => {
    const ok: AnalysisResult = { status: "ok", findings: [f("h", "high")], docUrls: ["https://t.example/terms"] };
    const d = deps(ok);
    const route = createRouter(d);
    expect(await route({ type: "analyze", docs }, 7)).toEqual(ok);
    expect(await route({ type: "analyze", docs }, 7)).toEqual(ok);
    expect(d.analyze).toHaveBeenCalledTimes(1);

    const err: AnalysisResult = { status: "error", reason: "timeout", message: "m", docUrls: [] };
    const d2 = deps(err);
    const route2 = createRouter(d2);
    const other: TermsDoc[] = [{ url: "https://o.example/t", kind: "text", text: "Other terms." }];
    await route2({ type: "analyze", docs: other }, 7);
    await route2({ type: "analyze", docs: other }, 7);
    expect(d2.analyze).toHaveBeenCalledTimes(2);
  });

  test("remembers the last result per tab and sets the badge", async () => {
    const ok: AnalysisResult = { status: "ok", findings: [f("a", "high"), f("b", "high")], docUrls: [] };
    const d = deps(ok);
    const route = createRouter(d);
    await route({ type: "analyze", docs }, 3);
    expect(await route({ type: "getTabResult", tabId: 3 }, undefined)).toEqual(ok);
    expect(await route({ type: "getTabResult", tabId: 4 }, undefined)).toBeNull();
    expect(d.setBadge).toHaveBeenCalledWith(3, "2", "#C62828");
    const rep: AnalysisResult = { status: "error", reason: "unreadable", message: "m", docUrls: [] };
    await route({ type: "report", result: rep }, 3);
    expect(await route({ type: "getTabResult", tabId: 3 }, undefined)).toEqual(rep);
    expect(d.tabs.set).toHaveBeenCalledWith(3, rep);
  });

  test("cached result reports the current document urls", async () => {
    const ok: AnalysisResult = { status: "ok", findings: [], docUrls: ["https://t.example/terms"] };
    const route = createRouter(deps(ok));
    await route({ type: "analyze", docs }, 1);
    const moved: TermsDoc[] = [{ ...docs[0], url: "https://t.example/terms?x=1" } as TermsDoc];
    expect(await route({ type: "analyze", docs: moved }, 1)).toMatchObject({ docUrls: ["https://t.example/terms?x=1"] });
  });

  test("badgeFor", () => {
    expect(badgeFor({ status: "ok", findings: [f("a", "medium")], docUrls: [] })).toEqual({ text: "✓", color: "#2E7D32" });
    expect(badgeFor({ status: "error", reason: "timeout", message: "", docUrls: [] })).toEqual({ text: "!", color: "#616161" });
    expect(badgeFor({ status: "ok", findings: [], docUrls: [], unreadUrls: ["u"] })).toEqual({ text: "!", color: "#616161" });
    expect(badgeFor({ status: "ok", findings: [f("a", "high")], docUrls: [], unreadUrls: ["u"] })).toEqual({ text: "1", color: "#C62828" });
  });
});
