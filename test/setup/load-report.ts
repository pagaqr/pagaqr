type Endpoint = "checkout" | "notice";
type Measure = (endpoint: Endpoint, run: () => Promise<readonly number[]>) => Promise<void>;

interface LoadSummary {
  readonly orders: number;
  readonly concurrency: number;
  readonly checkout: Latency;
  readonly notice: Latency;
  readonly errors: Readonly<Record<Endpoint, number>>;
}

interface Latency {
  readonly samples: number;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
}

function latency(samples: readonly number[]): Latency {
  const ordered = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) => ordered[Math.ceil(ordered.length * fraction) - 1] ?? null;
  return { samples: ordered.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95) };
}

export async function withLoadReport(
  context: { readonly orders: number; readonly concurrency: number },
  exercise: (measure: Measure) => Promise<void>,
  publish: (summary: LoadSummary) => void,
): Promise<LoadSummary> {
  const values: Record<Endpoint, number[]> = { checkout: [], notice: [] };
  const errors: Record<Endpoint, number> = { checkout: 0, notice: 0 };
  const measure: Measure = async (endpoint, run) => {
    try {
      const samples = await run();
      if (samples.length === 0 || samples.some((sample) => !Number.isFinite(sample) || sample < 0)) {
        throw new Error("Invalid request latency sample");
      }
      values[endpoint].push(...samples);
    } catch (cause) {
      errors[endpoint]++;
      throw cause;
    }
  };

  let report: LoadSummary;
  try {
    await exercise(measure);
  } finally {
    report = {
      ...context,
      checkout: latency(values.checkout),
      notice: latency(values.notice),
      errors,
    };
    publish(report);
  }
  return report;
}
