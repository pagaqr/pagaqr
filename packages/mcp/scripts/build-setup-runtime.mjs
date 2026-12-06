import { rolldown } from "rolldown";
import { fileURLToPath } from "node:url";

const bundle = await rolldown({
  input: fileURLToPath(new URL("./setup-runtime.mjs", import.meta.url)),
  platform: "node",
  external: ["pg", "parse5"],
});
try {
  await bundle.write({
    format: "es",
    file: fileURLToPath(new URL("../dist/setup/runtime.js", import.meta.url)),
  });
} finally {
  await bundle.close();
}
