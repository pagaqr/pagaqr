import { readFileSync } from "node:fs";

const options = process.argv.slice(2);
if (options.length > 1 || (options.length === 1 && options[0] !== "--fixture")) {
  throw new Error("Use artifact-name.mjs [--fixture] with the current artifact names on stdin");
}
const prefix = options[0] === "--fixture" ? "pagaqr-check" : "pagaqr-risk-check";
const expected = new RegExp(`^${prefix}-[a-f0-9]{40}$`);
const names = new Set(
  readFileSync(0, "utf8")
    .split(/\r?\n/)
    .filter((name) => expected.test(name)),
);
if (names.size !== 1) throw new Error(`Expected one current ${prefix} artifact on that run`);
process.stdout.write([...names][0] + "\n");
