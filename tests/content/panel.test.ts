// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { mountPanel } from "../../src/content/panel";
import type { Finding, Severity, TermsDoc } from "../../src/shared/types";

const f = (trigger: string, severity: Severity, cost = "x"): Finding => ({
  category: "penalty", trigger, cost, severity, quote: `quote for ${trigger}`,
});
const docs: TermsDoc[] = [{ url: "https://t.example/terms", kind: "text", text: "Terms text here." }];
const host = () => document.querySelector("[data-tc-warner]") as HTMLElement | null;
const shadowText = () => host()?.shadowRoot?.textContent ?? "";

let actions: { copyForClaude: Mock<(text: string) => Promise<void>>; openUrl: Mock<(url: string) => void> };
beforeEach(() => {
  document.body.innerHTML = "";
  actions = { copyForClaude: vi.fn(async (_t: string) => {}), openUrl: vi.fn((_u: string) => {}) };
});

describe("panel", () => {
  test("renders serious items with trigger, cost and quote", () => {
    const p = mountPanel(document, actions);
    p.render({
      kind: "result", host: "tickets.example", docs,
      result: {
        status: "ok", docUrls: ["https://t.example/terms"],
        findings: [f("Low one", "low"), f("If you can't deliver a ticket you sold", "high", "up to 300% of the ticket price"), f("Mid", "medium"), f("Low two", "low")],
      },
    });
    const text = shadowText();
    expect(text).toContain("T&C check — tickets.example");
    expect(text).toContain("2 serious, 2 minor");
    expect(text).toContain("If you can't deliver a ticket you sold");
    expect(text).toContain("→ up to 300% of the ticket price");
    const details = host()!.shadowRoot!.querySelectorAll("details");
    expect([...details].some((d) => d.textContent!.includes("quote for If you can't deliver"))).toBe(true);
    // serious item comes before the medium one
    expect(text.indexOf("If you can't deliver")).toBeLessThan(text.indexOf("Mid"));
  });

  test("model text is rendered as text, not HTML", () => {
    const p = mountPanel(document, actions);
    p.render({ kind: "result", host: "h", docs, result: { status: "ok", docUrls: [], findings: [f('<img src=x onerror="alert(1)">', "high")] } });
    expect(host()!.shadowRoot!.querySelector("img")).toBeNull();
  });

  test("no_helper shows install command and fallback", () => {
    const p = mountPanel(document, actions);
    p.render({ kind: "result", host: "h", docs, result: { status: "error", reason: "no_helper", message: "The helper isn't installed yet.", docUrls: [] } });
    const text = shadowText();
    expect(text).toContain("Couldn't check these terms");
    expect(text).toContain("The helper isn't installed yet.");
    expect(text).toContain("./helper/install.sh");
    expect(text).toContain("T-C folder you downloaded");
    expect(text).toContain("Check with Claude");
  });

  test("Check with Claude copies fallback text then opens claude.ai", async () => {
    const p = mountPanel(document, actions);
    p.render({ kind: "result", host: "h", docs, result: { status: "error", reason: "timeout", message: "slow", docUrls: [] } });
    const btn = [...host()!.shadowRoot!.querySelectorAll("button")].find((b) => b.textContent === "Check with Claude")!;
    btn.click();
    await vi.waitFor(() => expect(actions.openUrl).toHaveBeenCalledWith("https://claude.ai/new"));
    expect(actions.copyForClaude.mock.calls[0][0]).toContain("Terms text here.");
    expect(shadowText()).toContain("Copied — paste it into Claude");
  });

  test("unreadable shows links to the terms", () => {
    const p = mountPanel(document, actions);
    p.render({ kind: "result", host: "h", docs: [], result: { status: "error", reason: "unreadable", message: "m", docUrls: ["https://t.example/terms"] } });
    const a = host()!.shadowRoot!.querySelector("a") as HTMLAnchorElement;
    expect(a.href).toBe("https://t.example/terms");
    expect(a.textContent).toBe("Open terms");
  });

  test("no serious findings says so", () => {
    mountPanel(document, actions).render({ kind: "result", host: "h", docs, result: { status: "ok", docUrls: [], findings: [f("Low", "low")] } });
    expect(shadowText()).toContain("No money traps found");
  });

  test("unread documents are listed with links", () => {
    mountPanel(document, actions).render({ kind: "result", host: "h", docs, result: { status: "ok", docUrls: [], findings: [], unreadUrls: ["https://t.example/rental"] } });
    expect(shadowText()).toContain("Couldn't read");
    expect(shadowText()).not.toContain("No money traps found");
    const a = [...host()!.shadowRoot!.querySelectorAll("a")].find((x) => x.href === "https://t.example/rental");
    expect(a?.textContent).toBe("Open terms");
  });

  test("says what was checked", () => {
    const words = "word ".repeat(1234);
    mountPanel(document, actions).render({ kind: "result", host: "h", result: { status: "ok", docUrls: [], findings: [] },
      docs: [{ url: "https://www.ebay.com/help/policies/user-agreement?id=4259", kind: "text", text: words }, { url: "https://x.example/t.pdf", kind: "pdf", base64: "JVBERg==" }] });
    expect(shadowText()).toContain("Checked: www.ebay.com/help/policies/user-agreement (1,234 words)");
    expect(shadowText()).toContain("x.example/t.pdf (PDF)");
  });

  test("checking state renders its copy", () => {
    mountPanel(document, actions).render({ kind: "checking", host: "h" });
    expect(shadowText()).toContain("Checking terms…");
  });

  test("close button removes the host element", () => {
    const p = mountPanel(document, actions);
    p.render({ kind: "checking", host: "h" });
    (host()!.shadowRoot!.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click();
    expect(host()).toBeNull();
  });
});
