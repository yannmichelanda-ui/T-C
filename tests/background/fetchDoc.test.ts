import { describe, expect, test } from "vitest";
import { fetchDoc } from "../../src/background/fetchDoc";

const respond = (body: BodyInit, status = 200, type = "text/html; charset=utf-8") =>
  (async () => new Response(body, { status, headers: { "content-type": type } })) as unknown as typeof fetch;

describe("fetchDoc", () => {
  test("text/html → html", async () => {
    expect(await fetchDoc("https://t.example/terms", respond("<p>hi</p>")))
      .toEqual({ ok: true, kind: "html", html: "<p>hi</p>" });
  });

  test("application/pdf → base64", async () => {
    const r = await fetchDoc("https://t.example/terms", respond(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 200, "application/pdf"));
    expect(r).toEqual({ ok: true, kind: "pdf", base64: "JVBERg==" });
  });

  test("404 → ok:false, message includes 404", async () => {
    const r = await fetchDoc("https://t.example/terms", respond("nope", 404));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("404");
  });

  test("network error → ok:false", async () => {
    const failing = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    const r = await fetchDoc("https://t.example/terms", failing);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("Failed to fetch");
  });
});
