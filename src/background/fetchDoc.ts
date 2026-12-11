import type { FetchResult } from "../shared/types";

const TIMEOUT_MS = 15000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchDoc(url: string, fetchFn: typeof fetch = fetch): Promise<FetchResult> {
  try {
    const res = await fetchFn(url, { credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { ok: false, message: `The terms page answered with error ${res.status}.` };
    const type = res.headers.get("content-type") ?? "";
    const isPdf = type.includes("application/pdf") || new URL(url).pathname.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      return { ok: true, kind: "pdf", base64: toBase64(new Uint8Array(await res.arrayBuffer())) };
    }
    return { ok: true, kind: "html", html: await res.text() };
  } catch (e) {
    return { ok: false, message: `Couldn't download the terms: ${(e as Error).message}` };
  }
}
