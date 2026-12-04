import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const name = manifest.name;
if (typeof name !== "string" || !/^(?:pagaqr|@pagaqr\/[a-z0-9-]+)$/.test(name) || manifest.private) {
  throw new Error("Select a public PagaQR package before building its SBOM");
}
const launcher = process.env.npm_execpath;
if (!launcher) throw new Error("Run the SBOM through pnpm");
mkdirSync("dist", { recursive: true });
const args = [
  "--filter",
  name,
  "sbom",
  "--prod",
  "--lockfile-only",
  "--sbom-format",
  "cyclonedx",
  "--sbom-spec-version",
  "1.6",
  "--out",
  "dist/sbom.cdx.json",
];
const options = { stdio: "inherit", windowsHide: true, timeout: 60_000 };
if (/\.[cm]?js$/i.test(launcher)) execFileSync(process.execPath, [launcher, ...args], options);
else execFileSync(launcher, args, { ...options, shell: /\.cmd$/i.test(launcher) });
