export interface Detection {
  termsUrls: string[];
  confidence: "high" | "low";
}

const MAX_URLS = 3;

// Patterns run on lower-cased text with accents removed (see norm()).
const TERMS_RE =
  /\b(t&c|tos|agb|cgv|cgu)\b|terms|conditions|condiciones|terminos|termini|voorwaarden|condizioni|nutzungsbedingungen|geschaftsbedingungen|villkor|agreement|acuerdo|overeenkomst|vereinbarung|contrat d.utilisation|accordo|avtal/;
const ACCEPT_RE =
  /agree|accept|akzeptier|acepto|aceptar|akkoord|accetto|accettare|godkann|by (creating|signing|continuing|registering)/;
const SIGNUP_RE =
  /sign ?up|create account|create an account|\bregist|\bbook\b|\bpay\b|checkout|crear cuenta|account aanmaken|konto erstellen|creer un compte|inscri|crea account|iscriviti|acquista|skapa konto|\bkop\b|betala/;
// Cookie and site-usage notices are not sign-ups.
const SITE_NOTICE_RE = /cookie|(using|use of|browse|browsing) (this|our) (site|website)/;

function norm(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");
}

function isTermsLink(a: HTMLAnchorElement): boolean {
  return TERMS_RE.test(norm(a.textContent)) || TERMS_RE.test(norm(a.getAttribute("href")));
}

function hasAcceptContext(a: HTMLAnchorElement): boolean {
  const inChrome = a.closest("footer, nav") !== null;
  const maxDepth = inChrome ? 1 : 3;
  let el: Element | null = a.parentElement;
  for (let depth = 0; el && depth < maxDepth; depth++, el = el.parentElement) {
    if (el.tagName === "BODY" || el.tagName === "HTML") break;
    const text = norm(el.textContent);
    if (SITE_NOTICE_RE.test(text)) return false;
    if (el.tagName === "LABEL" || el.querySelector('input[type="checkbox"]')) return true;
    if (ACCEPT_RE.test(text)) return true;
  }
  return false;
}

function hasSignupSignal(doc: Document): boolean {
  if (doc.querySelector('input[type="password"]')) return true;
  const buttons = doc.querySelectorAll('button, input[type="submit"], [role="button"]');
  for (const b of Array.from(buttons)) {
    const label = b.tagName === "INPUT" ? (b as HTMLInputElement).value : b.textContent;
    if (SIGNUP_RE.test(norm(label))) return true;
  }
  return false;
}

function normaliseUrl(href: string | null, pageUrl: string): string | null {
  if (!href) return null;
  const h = href.trim();
  if (h === "" || h.startsWith("#") || /^(javascript|mailto|tel):/i.test(h)) return null;
  try {
    const u = new URL(h, pageUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

export function detectTermsPrompt(doc: Document, pageUrl: string): Detection | null {
  const urls: string[] = [];
  for (const a of Array.from(doc.querySelectorAll("a"))) {
    if (!isTermsLink(a) || !hasAcceptContext(a)) continue;
    const url = normaliseUrl(a.getAttribute("href"), pageUrl);
    if (url && !urls.includes(url)) urls.push(url);
    if (urls.length === MAX_URLS) break;
  }
  if (urls.length === 0) return null;
  return { termsUrls: urls, confidence: hasSignupSignal(doc) ? "high" : "low" };
}

/** Every terms-like link on the page, wherever it is (footer included). Used by "Check this page". */
export function findTermsLinks(doc: Document, pageUrl: string): string[] {
  const urls: string[] = [];
  for (const a of Array.from(doc.querySelectorAll("a"))) {
    if (!isTermsLink(a)) continue;
    const url = normaliseUrl(a.getAttribute("href"), pageUrl);
    if (url && !urls.includes(url)) urls.push(url);
    if (urls.length === MAX_URLS) break;
  }
  return urls;
}

/** True when the page itself looks like a terms document (by its address or title). */
export function looksLikeTermsPage(doc: Document, pageUrl: string): boolean {
  let path = "";
  try {
    path = new URL(pageUrl).pathname;
  } catch {
    /* ignore */
  }
  return TERMS_RE.test(norm(path)) || TERMS_RE.test(norm(doc.title));
}
