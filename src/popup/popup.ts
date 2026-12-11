import { sortFindings } from "../shared/findings";
import type { AnalysisResult } from "../shared/types";

const out = document.getElementById("result")!;

function line(text: string, cls: string): HTMLElement {
  const d = document.createElement("div");
  d.className = cls;
  d.textContent = text;
  return d;
}

function show(r: AnalysisResult) {
  out.replaceChildren();
  out.className = "";
  if (r.status === "error") {
    out.append(line("Couldn't check these terms", "error"), line(r.message, "muted"));
    return;
  }
  const serious = sortFindings(r.findings).filter((f) => f.severity !== "low");
  if (!serious.length) out.append(line("✓ No money traps found", "muted"));
  for (const f of serious) {
    const item = line("", "item");
    item.append(line(f.trigger, "trigger"), line(`→ ${f.cost}`, ""));
    out.append(item);
  }
  const minor = r.findings.length - serious.length;
  if (minor) out.append(line(`${minor} minor item${minor === 1 ? "" : "s"} — see the panel on the page`, "muted"));
}

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return;
  const r = (await chrome.runtime.sendMessage({ type: "getTabResult", tabId: tab.id })) as AnalysisResult | null;
  if (r) show(r);
  document.getElementById("check")!.addEventListener("click", async () => {
    await chrome.tabs.sendMessage(tab.id!, { type: "checkThisPage" });
    window.close();
  });
}

document.getElementById("options")!.addEventListener("click", (e) => {
  e.preventDefault();
  void chrome.runtime.openOptionsPage();
});
void main();
