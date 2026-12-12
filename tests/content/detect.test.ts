import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, test } from "vitest";
import { detectTermsPrompt, findTermsLinks } from "../../src/content/detect";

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

  test("eBay-style 'User Agreement' sign-up → high", () => {
    const d = detectTermsPrompt(doc(`<form><input type="email"><input type="password">
      <p>By selecting Create personal account, you agree to our <a href="https://www.ebay.com/help/policies/user-agreement?id=4259">User Agreement</a> and acknowledge reading our <a href="/privacy">User Privacy Notice</a>.</p>
      <button>Create personal account</button></form>`), PAGE);
    expect(d).toEqual({ termsUrls: ["https://www.ebay.com/help/policies/user-agreement?id=4259"], confidence: "high" });
  });

  test.each([
    ["DE", 'Ich akzeptiere die <a href="/x">Nutzungsvereinbarung</a>'],
    ["ES", 'Acepto el <a href="/x">Acuerdo de usuario</a>'],
    ["NL", 'Ik ga akkoord met de <a href="/x">gebruikersovereenkomst</a>'],
    ["FR", "J'accepte le <a href=\"/x\">contrat d'utilisation</a>"],
    ["IT", 'Accetto l\'<a href="/x">accordo per gli utenti</a>'],
    ["SV", 'Jag godkänner <a href="/x">användaravtalet</a>'],
  ])("agreement wording: %s", (_lang, label) => {
    const d = detectTermsPrompt(doc(`<form><input type="password"><label><input type="checkbox"> ${label}</label></form>`), PAGE);
    expect(d?.termsUrls).toEqual(["https://shop.example/x"]);
  });

  test("findTermsLinks finds footer terms links on a home page", () => {
    const home = doc(`<main><h1>Deals</h1><a href="/c/phones">Phones</a></main>
      <footer><a href="/help/user-agreement">User Agreement</a> <a href="/privacy">Privacy</a> <a href="/cookies">Cookies</a> <a href="/terms#x">Terms</a></footer>`);
    expect(findTermsLinks(home, "https://shop.example/")).toEqual(["https://shop.example/help/user-agreement", "https://shop.example/terms"]);
    expect(findTermsLinks(doc("<p>No legal links</p>"), PAGE)).toEqual([]);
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
