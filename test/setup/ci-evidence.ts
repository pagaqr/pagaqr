import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import type { Reporter, TestModule } from "vitest/node";

export default class CiEvidence implements Reporter {
  onTestRunEnd(
    modules: ReadonlyArray<TestModule>,
    errors: ReadonlyArray<unknown>,
    reason: "passed" | "interrupted" | "failed",
  ): void {
    const destination = process.env["PAGAQR_CI_EVIDENCE_FILE"];
    if (!destination) throw new Error("The CI evidence path is required");
    const batteries = new Map<
      string,
      { name: string; count: number; workers: number | string | undefined }
    >();
    for (const module of modules) {
      const name = module.project.name;
      const battery = batteries.get(name) ?? { name, count: 0, workers: module.project.config.maxWorkers };
      for (const test of module.children.allTests()) {
        const state = test.result().state;
        if (state === "passed" || state === "failed") battery.count++;
      }
      batteries.set(name, battery);
    }
    writeFileSync(
      destination,
      JSON.stringify({
        sha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
        job: process.env["GITHUB_JOB"] ?? "",
        profile: process.env["TEST_PROFILE"] ?? "",
        node: process.versions.node,
        processors: availableParallelism(),
        status: reason === "passed" && errors.length === 0 ? "success" : "failure",
        batteries: [...batteries.values()].sort((a, b) => a.name.localeCompare(b.name)),
      }) + "\n",
    );
  }
}
