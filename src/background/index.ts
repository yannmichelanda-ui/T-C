import { fetchDoc } from "./fetchDoc";
import { analyzeViaHelper, pingHelper } from "./helperClient";
import { createRouter } from "./router";
import type { AnalysisResult, Msg } from "../shared/types";

// Per-tab results live in session storage: the MV3 worker is stopped when idle, so memory would forget them.
const tabKey = (tabId: number) => `tab:${tabId}`;
const tabs = {
  async get(tabId: number): Promise<AnalysisResult | null> {
    const got = await chrome.storage.session.get(tabKey(tabId));
    return (got[tabKey(tabId)] as AnalysisResult | undefined) ?? null;
  },
  async set(tabId: number, result: AnalysisResult): Promise<void> {
    await chrome.storage.session.set({ [tabKey(tabId)]: result });
  },
  async clear(tabId: number): Promise<void> {
    await chrome.storage.session.remove(tabKey(tabId));
  },
};

const route = createRouter({
  fetchDoc,
  analyze: analyzeViaHelper,
  ping: pingHelper,
  getModel: async () => {
    const { model } = await chrome.storage.local.get("model");
    return typeof model === "string" && model.trim() ? model.trim() : null;
  },
  setBadge: (tabId, text, color) => {
    chrome.action.setBadgeText({ tabId, text }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  },
  tabs,
});

// A new page in the tab starts with no result.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") void tabs.clear(tabId);
});
chrome.tabs.onRemoved.addListener((tabId) => void tabs.clear(tabId));

chrome.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
  route(msg, sender.tab?.id).then(sendResponse, (e) => sendResponse({ status: "error", reason: "claude_error", message: String(e), docUrls: [] }));
  return true;
});
