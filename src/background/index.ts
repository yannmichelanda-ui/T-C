import { fetchDoc } from "./fetchDoc";
import { analyzeViaHelper, pingHelper } from "./helperClient";
import { createRouter } from "./router";
import type { Msg } from "../shared/types";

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
});

chrome.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
  route(msg, sender.tab?.id).then(sendResponse, (e) => sendResponse({ status: "error", reason: "claude_error", message: String(e), docUrls: [] }));
  return true;
});
