import type { AnalysisResult } from "../shared/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function load() {
  const { model } = await chrome.storage.local.get("model");
  $<HTMLInputElement>("model").value = typeof model === "string" ? model : "";
}

$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({ model: $<HTMLInputElement>("model").value.trim() });
  $("saveStatus").textContent = "Saved.";
});

$("test").addEventListener("click", async () => {
  const status = $("testStatus");
  status.className = "status";
  status.textContent = "Testing…";
  const r = (await chrome.runtime.sendMessage({ type: "testHelper" })) as AnalysisResult;
  if (r.status === "ok") {
    status.className = "status ok";
    status.textContent = "Helper works.";
  } else {
    status.className = "status bad";
    status.textContent = r.message;
  }
});

void load();
