import { expect, test } from "vitest";
import { directRuntimeDependencies, reviewMaintenance } from "../../tools/dependency-maintenance.js";

const date = new Date("2026-12-05T00:00:00Z");
const recent = {
  full_name: "owner/maintained",
  archived: false,
  disabled: false,
  pushed_at: "2026-12-01T00:00:00Z",
};

test("derives the external dependencies and peers without treating the workspace as npm", () => {
  expect(
    directRuntimeDependencies([
      { dependencies: { store: "workspace:*", server: "catalog:" }, devDependencies: { peer: "*" } },
      { peerDependencies: { peer: "*", server: "^1.0.0" }, optionalDependencies: { optional: "*" } },
    ]),
  ).toEqual(["optional", "peer", "server"]);
});

test("checks only reviewed repositories and records recent, inactive and unverified upstreams", async () => {
  const queried: string[] = [];
  const review = await reviewMaintenance(
    ["verified", "inactive", "no-source", "unlisted"],
    { verified: "owner/maintained", inactive: "owner/inactive", "no-source": null },
    (repository) => {
      queried.push(repository);
      return Promise.resolve({
        ...recent,
        full_name: repository,
        pushed_at: repository === "owner/inactive" ? "2024-08-23T00:00:00Z" : recent.pushed_at,
      });
    },
    date,
  );
  expect(queried.sort()).toEqual(["owner/inactive", "owner/maintained"]);
  expect(review.map(({ name, state }) => [name, state])).toEqual([
    ["verified", "active"],
    ["inactive", "review-needed"],
    ["no-source", "unverified"],
    ["unlisted", "unapproved"],
  ]);
});

test("records archived, mismatched and unavailable upstreams without trusting substitute data", async () => {
  const review = await reviewMaintenance(
    ["archived", "renamed", "down"],
    { archived: "owner/archived", renamed: "owner/renamed", down: "owner/down" },
    (repository) => {
      if (repository === "owner/down") return Promise.reject(new Error("synthetic API outage"));
      return Promise.resolve(
        repository === "owner/archived" ? { ...recent, full_name: repository, archived: true } : recent,
      );
    },
    date,
  );
  expect(review.map(({ state }) => state)).toEqual(["blocked", "unverified", "unverified"]);
});
