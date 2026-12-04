type Endpoint = "checkout" | "notice";

interface Measurement {
  readonly durationMs: number;
  readonly passed: boolean;
}

type Measure = (endpoint: Endpoint, run: () => Promise<readonly Measurement[]>) => Promise<void>;

interface LoadSummary {
  readonly orders: number;
  readonly concurrency: number;
  readonly checkout: Latency;
  readonly notice: Latency;
  readonly errors: Readonly<Record<Endpoint | "noticeControl", number>>;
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

export function noticeMeasurements(body: unknown, durations: string | null): readonly Measurement[] {
  const deliveries =
    body && typeof body === "object" ? (body as Record<string, unknown>)["deliveries"] : undefined;
  const isStatus = (status: unknown): status is number =>
    typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599;
  if (
    !Array.isArray(deliveries) ||
    deliveries.length !== 2 ||
    !deliveries.every(isStatus) ||
    !durations ||
    !/^\d+(?:\.\d+)?,\d+(?:\.\d+)?$/.test(durations)
  ) {
    throw new Error("The synthetic provider did not report both notice outcomes");
  }
  return durations
    .split(",")
    .map((ms, index) => ({ durationMs: Number(ms), passed: deliveries[index] === 200 }));
}

export async function withLoadReport(
  context: { readonly orders: number; readonly concurrency: number },
  exercise: (measure: Measure) => Promise<void>,
  publish: (summary: LoadSummary) => void,
): Promise<LoadSummary> {
  const values: Record<Endpoint, number[]> = { checkout: [], notice: [] };
  const errors = { checkout: 0, notice: 0, noticeControl: 0 };
  const measure: Measure = async (endpoint, run) => {
    let samples: readonly Measurement[];
    try {
      samples = await run();
      if (
        samples.length === 0 ||
        samples.some(({ durationMs }) => !Number.isFinite(durationMs) || durationMs < 0)
      ) {
        throw new Error("Invalid request latency sample");
      }
    } catch (cause) {
      errors[endpoint === "notice" ? "noticeControl" : "checkout"]++;
      throw cause;
    }
    const completed = samples.filter(({ passed }) => passed).map(({ durationMs }) => durationMs);
    const failed = samples.length - completed.length;
    values[endpoint].push(...completed);
    errors[endpoint] += failed;
    if (failed > 0) throw new Error("A synthetic delivery failed");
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
