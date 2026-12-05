import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const LABELS = {
  cumple: "Cumple",
  habilita: "Habilita",
  parcial: "Parcial",
  "habilita-parcial": "Habilita en parte",
  "no-cumple": "No cumple",
  "no-habilita": "No habilita",
  estorba: "Estorba",
  "no-verificable": "No verificable",
  "no-aplica": "No aplica",
} as const;

export interface AuditRequirement {
  readonly framework: string;
  readonly id: string;
  readonly result: string;
  readonly risks: readonly string[];
}

export const auditResultLabel = (result: string): string | undefined =>
  Object.hasOwn(LABELS, result) ? LABELS[result as keyof typeof LABELS] : undefined;
export const requirementKey = (framework: string, id: string): string => JSON.stringify([framework, id]);

export function isRiskList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.every((risk: unknown) => typeof risk === "string" && /^pq-(?:0[1-9]|[1-4]\d|5[0-5])$/.test(risk))
  );
}

/** The catalogue carries the audit metadata, including requirements that do not cite a file. */
export function readAuditCatalogue(root: string): AuditRequirement[] {
  const directory = join(root, "docs/compliance/matriz");
  const data = JSON.parse(readFileSync(join(directory, "catalogo-requisitos.json"), "utf8")) as {
    version: number;
    requirements: AuditRequirement[];
  };
  if (data.version !== 1 || !Array.isArray(data.requirements) || data.requirements.length === 0) {
    throw new Error("Invalid published audit catalogue");
  }
  const entries = new Map<string, AuditRequirement>();
  for (const requirement of data.requirements) {
    const key = requirementKey(requirement.framework, requirement.id);
    if (
      !requirement.id ||
      auditResultLabel(requirement.result) === undefined ||
      !isRiskList(requirement.risks) ||
      new Set(requirement.risks).size !== requirement.risks.length ||
      entries.has(key)
    ) {
      throw new Error("Invalid requirement in published audit catalogue: " + key);
    }
    entries.set(key, requirement);
  }
  for (const file of readdirSync(directory).filter((name) => name.endsWith(".md"))) {
    const matrix = readFileSync(join(directory, file), "utf8").split(/^## Matriz\r?$/m)[1];
    if (matrix === undefined) continue;
    for (const line of matrix.split(/\r?\n/)) {
      if (!line.startsWith("| ") || !line.endsWith(" |")) continue;
      const [id, , , result] = line.slice(2, -2).split(" | ");
      if (!id || id === "Requisito" || id === "---") continue;
      const key = requirementKey(file.slice(0, -3), id);
      const requirement = entries.get(key);
      if (!requirement || (result !== undefined && result !== auditResultLabel(requirement.result))) {
        throw new Error("Published matrix differs from audit catalogue: " + key);
      }
      entries.delete(key);
    }
  }
  if (entries.size > 0)
    throw new Error("Audit catalogue cites a requirement absent from the published matrices");
  return data.requirements;
}
