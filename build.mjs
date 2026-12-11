import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
const common = { bundle: true, target: "chrome120", logLevel: "warning" };
await build({ ...common, entryPoints: ["src/content/index.ts"], outfile: "dist/content.js", format: "iife" });
await build({ ...common, entryPoints: ["src/background/index.ts"], outfile: "dist/background.js", format: "esm" });
await build({ ...common, entryPoints: ["src/options/options.ts"], outfile: "dist/options.js", format: "iife" });
await build({ ...common, entryPoints: ["src/popup/popup.ts"], outfile: "dist/popup.js", format: "iife" });
cpSync("manifest.json", "dist/manifest.json");
cpSync("src/options/options.html", "dist/options.html");
cpSync("src/popup/popup.html", "dist/popup.html");
console.log("Built dist/");
