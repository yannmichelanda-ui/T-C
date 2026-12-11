import { expect, test } from "vitest";
import { buildFallbackText } from "../../src/shared/fallbackPrompt";

test("buildFallbackText includes the question and text docs", () => {
  const t = buildFallbackText([{ url: "https://a.example/terms", kind: "text", text: "Penalty of 300%." }]);
  expect(t).toMatch(/cost me money/);
  expect(t).toContain("https://a.example/terms");
  expect(t).toContain("Penalty of 300%.");
});

test("buildFallbackText lists pdfs by url", () => {
  const t = buildFallbackText([{ url: "https://b.example/t.pdf", kind: "pdf", base64: "JVBERg==" }]);
  expect(t).toContain("https://b.example/t.pdf");
  expect(t).not.toContain("JVBERg==");
});
