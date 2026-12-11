import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { extensionIdFromKey } from "../../scripts/extension-id.mjs";

test("extension-id.txt matches the manifest key", () => {
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  const id = extensionIdFromKey(manifest.key);
  expect(id).toMatch(/^[a-p]{32}$/);
  expect(readFileSync("helper/extension-id.txt", "utf8").trim()).toBe(id);
});
