import { cp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(clientDir, "..");
const clientDist = path.join(clientDir, "dist");
const rootDist = path.join(repoRoot, "dist");
const workspaceFile = path.join(repoRoot, "pnpm-workspace.yaml");

if (!existsSync(workspaceFile)) {
  process.exit(0);
}

if (!existsSync(clientDist)) {
  throw new Error(`Expected Vite output at ${clientDist}`);
}

await rm(rootDist, { recursive: true, force: true });
await cp(clientDist, rootDist, { recursive: true });
