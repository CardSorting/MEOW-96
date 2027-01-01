#!/usr/bin/env node
/** [LAYER: UI] */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const target = path.resolve(__dirname, "../vendor/heav3ns-joy/bin/joy-trinity.mjs");

if (!fs.existsSync(target)) {
  console.error("[joy-trinity] Error: Could not locate vendor/heav3ns-joy/bin/joy-trinity.mjs");
  process.exit(1);
}

const child = spawn(process.execPath, [target, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: process.env,
});
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
