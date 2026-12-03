import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { relative, resolve } from "node:path";
import type { FullConfig, FullResult, Reporter, Suite } from "@playwright/test/reporter";
import { resolveProfile } from "../../../../test/setup/execution-profiles.js";

export default class CiReporter implements Reporter {
  private config?: FullConfig;
  private suite?: Suite;

  onBegin(config: FullConfig, suite: Suite): void {
    this.config = config;
    this.suite = suite;
  }

  onEnd(result: FullResult): void {
    const file = process.env["PAGAQR_E2E_RESULT_FILE"];
    if (!file || !this.config || !this.suite) throw new Error("Missing browser CI evidence destination");
    const tests = this.suite.allTests();
    writeFileSync(
      file,
      JSON.stringify({
        sha: process.env["PAGAQR_E2E_BUILT_SHA"],
        status: result.status,
        profile: resolveProfile(process.env),
        node: process.versions.node,
        processors: availableParallelism(),
        workers: this.config.workers,
        projects: this.config.projects.map((project) => project.name),
        cases: tests.map(
          (test) =>
            relative(resolve(import.meta.dirname, ".."), test.location.file).replaceAll("\\", "/") +
            " > " +
            test.title,
        ),
        count: tests.length,
        passed: tests.filter((test) => test.results.at(-1)?.status === "passed").length,
      }),
    );
  }
}
