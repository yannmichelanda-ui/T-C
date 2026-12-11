import { Readability } from "@mozilla/readability";

export const MIN_TERMS_CHARS = 500;

function clean(text: string): string {
  return text
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToText(
  html: string,
  url: string,
): { ok: true; text: string } | { ok: false; reason: "unreadable" } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = doc.createElement("base");
  base.href = url;
  doc.head?.appendChild(base);
  doc.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
  const article = new Readability(doc.cloneNode(true) as Document).parse();
  let text = article?.textContent ?? "";
  if (text.trim().length < MIN_TERMS_CHARS) {
    doc.querySelectorAll("nav, header, footer").forEach((el) => el.remove());
    text = doc.body?.textContent ?? "";
  }
  text = clean(text);
  if (text.length < MIN_TERMS_CHARS) return { ok: false, reason: "unreadable" };
  return { ok: true, text };
}
