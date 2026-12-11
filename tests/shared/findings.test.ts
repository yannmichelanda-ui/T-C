import { describe, expect, test } from "vitest";
import { shouldShowPanel, sortFindings, summarize } from "../../src/shared/findings";
import type { Finding, Severity } from "../../src/shared/types";

const f = (trigger: string, severity: Severity): Finding => ({
  category: "penalty", trigger, cost: "x", severity, quote: "q",
});

describe("findings helpers", () => {
  test("sortFindings orders high, medium, low and keeps order within a level", () => {
    const out = sortFindings([f("A", "low"), f("B", "high"), f("C", "medium"), f("D", "high")]);
    expect(out.map((x) => x.trigger)).toEqual(["B", "D", "C", "A"]);
  });

  test("summarize counts by severity", () => {
    expect(summarize([f("A", "low"), f("B", "high"), f("C", "medium"), f("D", "high")]))
      .toEqual({ high: 2, medium: 1, low: 1 });
  });

  test("shouldShowPanel: true for errors; true with a medium; false with only low or none", () => {
    expect(shouldShowPanel({ status: "error", reason: "timeout", message: "m", docUrls: [] })).toBe(true);
    expect(shouldShowPanel({ status: "ok", findings: [f("A", "low"), f("B", "medium")], docUrls: [] })).toBe(true);
    expect(shouldShowPanel({ status: "ok", findings: [f("A", "low")], docUrls: [] })).toBe(false);
    expect(shouldShowPanel({ status: "ok", findings: [], docUrls: [] })).toBe(false);
    expect(shouldShowPanel({ status: "ok", findings: [], docUrls: [], unreadUrls: ["u"] })).toBe(true);
  });
});
