// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { htmlToText } from "../../src/content/htmlToText";

describe("htmlToText", () => {
  test("extracts article text and drops nav/script", () => {
    const r = htmlToText(readFileSync("tests/fixtures/pages/terms-page.html", "utf8"), "https://t.example/terms");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text).toContain("penalty of up to 300% of the ticket price");
    expect(r.text).not.toContain("tracking-script-content");
    expect(r.text).not.toContain("Help centre");
  });

  test("flags near-empty pages", () => {
    expect(htmlToText('<div id="root"></div><script>render()</script>', "https://t.example/terms"))
      .toEqual({ ok: false, reason: "unreadable" });
  });
});
