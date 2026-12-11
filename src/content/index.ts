import { Orchestrator } from "./orchestrator";
import { mountPanel } from "./panel";
import type { Msg } from "../shared/types";

const panel = mountPanel(document, {
  copyForClaude: (text) => navigator.clipboard.writeText(text),
  openUrl: (url) => void window.open(url, "_blank", "noopener"),
});

const orchestrator = new Orchestrator({
  doc: document,
  get pageUrl() {
    return location.href;
  },
  send: (m) => chrome.runtime.sendMessage(m),
  panel,
});

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleScan() {
  clearTimeout(timer);
  timer = setTimeout(() => void orchestrator.scan(), 500);
}

void orchestrator.scan();
new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });

chrome.runtime.onMessage.addListener((msg: Msg) => {
  if (msg.type === "checkThisPage") void orchestrator.checkThisPage();
});
