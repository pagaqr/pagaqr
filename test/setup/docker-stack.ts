import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

export const DOCKER_ROOT = join(import.meta.dirname, "..", "..");

export interface StackImages {
  shop: string;
  mock: string;
  demo: string;
  demoPrepare: string;
  hidden: string;
  canary: string;
  buildOutput: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    stackImages: StackImages;
  }
}

export function docker(args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync("docker", args, {
    cwd: DOCKER_ROOT,
    ...(env ? { env: { ...process.env, ...env } } : {}),
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    timeout: 480_000,
  }).trim();
}

export function dockerResult(args: string[], env?: NodeJS.ProcessEnv) {
  return spawnSync("docker", args, {
    cwd: DOCKER_ROOT,
    ...(env ? { env: { ...process.env, ...env } } : {}),
    encoding: "utf8",
    windowsHide: true,
    timeout: 120_000,
  });
}

function limitedBuilder(): string {
  const worktree = createHash("sha256").update(DOCKER_ROOT.toLowerCase()).digest("hex").slice(0, 10);
  const name = "pagaqr-carril-b-" + worktree;
  if (dockerResult(["buildx", "inspect", name]).status !== 0) {
    docker([
      "buildx",
      "create",
      "--name",
      name,
      "--driver",
      "docker-container",
      "--driver-opt",
      "memory=3g,cpu-period=100000,cpu-quota=200000",
      "--buildkitd-config",
      join(DOCKER_ROOT, "test", "setup", "docker-buildkit.toml"),
    ]);
  }
  docker(["buildx", "inspect", name, "--bootstrap"]);
  const container = "buildx_buildkit_" + name + "0";
  const limits = docker([
    "inspect",
    "--format",
    "{{.HostConfig.Memory}} {{.HostConfig.CpuQuota}} {{.HostConfig.CpuPeriod}}",
    container,
  ]);
  const config = docker(["exec", container, "cat", "/etc/buildkit/buildkitd.toml"]);
  if (limits !== "3221225472 200000 100000" || !/^max-parallelism\s*=\s*1$/m.test(config))
    throw new Error("The Compose builder does not enforce the laboratory resource limits");
  return name;
}

export default function setup(project: TestProject): void {
  const builder = limitedBuilder();
  const suffix = randomUUID().slice(0, 8);
  const shop = "pagaqr-compose-shop:" + suffix;
  const mock = "pagaqr-compose-pey:" + suffix;
  const demo = "pagaqr-demo:" + suffix;
  const demoPrepare = "pagaqr-demo-prepare:" + suffix;
  const hidden = "tools/compose-shop/src/.env.context-canary-" + suffix;
  const path = join(DOCKER_ROOT, hidden);
  const canary = "private-context-canary-" + randomUUID();
  writeFileSync(path, canary, { flag: "wx" });
  try {
    const buildOutput = [
      [shop, "production"],
      [mock, "mock"],
      [demoPrepare, "demo-prepare"],
      [demo, "demo"],
    ]
      .map(([image, target]) => {
        const result = spawnSync(
          "docker",
          [
            "buildx",
            "build",
            "--builder",
            builder,
            "--load",
            "--progress=plain",
            "--target",
            target ?? "",
            "--tag",
            image ?? "",
            ".",
          ],
          { cwd: DOCKER_ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 480_000 },
        );
        const output = result.stdout + result.stderr;
        if (result.status !== 0) throw new Error("Fixture image build failed:\n" + output);
        return output;
      })
      .join("\n");
    project.provide("stackImages", { shop, mock, demo, demoPrepare, canary, hidden, buildOutput });
  } finally {
    unlinkSync(path);
  }
}
