import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, test } from "vitest";
import { detectTermsPrompt } from "../../src/content/detect";

const PAGE = "https://shop.example/signup";
const fixture = (name: string) =>
  new JSDOM(readFileSync(`tests/fixtures/pages/${name}`, "utf8")).window.document;
const doc = (body: string) => new JSDOM(`<!doctype html><body>${body}</body>`).window.document;

describe("detectTermsPrompt", () => {
  test("signup form with 'I agree to the Terms' checkbox → high, one url", () => {
    expect(detectTermsPrompt(fixture("signup-checkbox.html"), PAGE)).toEqual({
      termsUrls: ["https://shop.example/terms"],
      confidence: "high",
    });
  });

  test("'By creating an account you agree to our Terms' → high", () => {
    const d = detectTermsPrompt(fixture("signup-bycreating.html"), PAGE);
    expect(d?.confidence).toBe("high");
    expect(d?.termsUrls).toEqual(["https://rent.example/legal/terms-of-service"]);
  });

  test("footer-only Terms link → null", () => {
    expect(detectTermsPrompt(fixture("footer-only.html"), PAGE)).toBeNull();
  });

  test("accept checkbox but no signup signal → low", () => {
    expect(detectTermsPrompt(fixture("newsletter-consent.html"), PAGE)?.confidence).toBe("low");
  });

  test.each([
    ["DE", 'Ich akzeptiere die <a href="/agb">AGB</a>'],
    ["ES", 'Acepto los <a href="/legal">términos y condiciones</a>'],
    ["NL", 'Ik ga akkoord met de <a href="/av">algemene voorwaarden</a>'],
    ["FR", "J'accepte les <a href=\"/cgv\">CGV</a>"],
    ["IT", 'Accetto i <a href="/termini">termini e condizioni</a>'],
    ["SV", 'Jag godkänner <a href="/villkor">användarvillkoren</a>'],
  ])("multilingual: %s", (_lang, label) => {
    const d = detectTermsPrompt(
      doc(`<form><input type="password"><label><input type="checkbox"> ${label}</label></form>`),
      PAGE,
    );
    expect(d?.confidence).toBe("high");
    expect(d?.termsUrls).toHaveLength(1);
  });

  test("cookie banner 'by continuing to use this site' → not high", () => {
    expect(detectTermsPrompt(fixture("cookie-banner.html"), PAGE)?.confidence ?? null).not.toBe("high");
  });

  test("a lone Continue button is not a sign-up signal", () => {
    const d = detectTermsPrompt(doc('<p>I agree to the <a href="/terms">Terms</a></p><button>Continue</button>'), PAGE);
    expect(d?.confidence).toBe("low");
  });

  test("normalises links", () => {
    const hrefs = ["/terms", "/terms#fees", "javascript:void(0)", "#", "https://x.com/rental-terms", "/a-terms", "/b-terms"];
    const links = hrefs.map((h) => `<a href="${h}">terms</a>`).join(" ");
    const d = detectTermsPrompt(
      doc(`<form><input type="password"><p>By signing up you agree to our ${links}</p></form>`),
      PAGE,
    );
    expect(d?.termsUrls).toEqual([
      "https://shop.example/terms",
      "https://x.com/rental-terms",
      "https://shop.example/a-terms",
    ]);
  });
});
