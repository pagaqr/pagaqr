/**
 * Contract between the person-only setup wizard and each of its steps.
 *
 * The frame owns the terminal: it captures secrets masked, shows each step's
 * pending changes, asks for confirmation and prints redacted output. A step
 * never prints, never reads the terminal or `process.env`, and never returns
 * a secret inside a summary, a change line or a reason.
 */

/** Secrets the frame captures masked, on first use, from a real terminal only. */
export type SecretName = "PEY_API_KEY" | "VERCEL_TOKEN" | "DATABASE_OWNER_URL";

export type StepStatus =
  /** Nothing left to do; `summary` is one plain-Spanish line without secrets. */
  | { readonly kind: "done"; readonly summary: string }
  /** What `apply` would change, one plain-Spanish line per change, without secrets. */
  | { readonly kind: "pending"; readonly changes: readonly string[] }
  /** Cannot continue; `next` tells the person what to do outside the wizard. */
  | { readonly kind: "blocked"; readonly reason: string; readonly next: string };

/** A runtime variable the store needs; the hosting step publishes it. */
export interface EnvValue {
  readonly value: string;
  /** Published as a sensitive variable and never compared or shown back. */
  readonly sensitive: boolean;
}

export interface SetupContext {
  readonly projectDir: string;
  readonly environment: "test" | "production";
  readonly fetch: typeof globalThis.fetch;
  readonly signal: AbortSignal;
  /** Returns a secret, asking the person for it masked the first time. */
  secret(name: SecretName): Promise<string>;
  /** Records a runtime variable for the store; a later call replaces it. */
  provide(name: string, value: EnvValue): void;
  provided(): ReadonlyMap<string, EnvValue>;
  /** Persists a non-secret fact (an id, a project name) so a rerun can inspect it. */
  remember(key: string, value: string): void;
  recall(key: string): string | undefined;
  /** Asks a non-secret question; with options, the answer is one of them. */
  ask(question: string, options?: readonly string[]): Promise<string>;
}

export interface SetupStep {
  /** Stable kebab-case id, used for `remember` keys and `--revisar` output. */
  readonly id: string;
  /** Plain-Spanish title shown to the person. */
  readonly title: string;
  /** Read-only against every external service; may call `provide` with known values. */
  inspect(context: SetupContext): Promise<StepStatus>;
  /** Runs only after the person confirmed `inspect`'s changes; rerunning it changes nothing twice. */
  apply(context: SetupContext): Promise<StepStatus>;
}
