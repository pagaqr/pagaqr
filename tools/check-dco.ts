import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
}

export function commitsWithoutDco(cwd: string, base: string, head: string): string[] {
  if (!/^[a-f0-9]{40}$/.test(base) || !/^[a-f0-9]{40}$/.test(head)) throw new Error("Invalid DCO range");
  const commits = git(cwd, "rev-list", base + ".." + head)
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  return commits.filter((sha) => {
    const [name, email, trailers = ""] = git(
      cwd,
      "show",
      "-s",
      "--format=%an%x00%ae%x00%(trailers:key=Signed-off-by,valueonly,separator=%x1e)",
      sha,
    )
      .trimEnd()
      .split("\0");
    return !trailers.split("\x1e").includes(`${name} <${email}>`);
  });
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const missing = commitsWithoutDco(
    process.cwd(),
    process.env["DCO_BASE"] ?? "",
    process.env["DCO_HEAD"] ?? "",
  );
  if (missing.length) throw new Error("Missing matching DCO sign-off: " + missing.join(", "));
  console.info("DCO sign-offs match the authors in the pull request range");
}
