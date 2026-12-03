import { once } from "node:events";
import { createServer } from "node:http";
import { expect, test } from "vitest";
import { HOST, startProductionStore } from "../../apps/demo/e2e/support/production.js";

test("rejects a competing HTTP server while the launched child is still alive", async () => {
  const contender = createServer((_request, response) => response.end("contender"));
  await once(contender.listen(0, HOST), "listening");
  let store: Awaited<ReturnType<typeof startProductionStore>> | undefined;
  try {
    const address = contender.address();
    if (!address || typeof address === "string") throw new Error("Expected the contender's TCP port");
    const result = await startProductionStore(process.cwd(), process.env, address.port, {
      file: process.execPath,
      args: ["-e", "setTimeout(() => { process.exitCode = 1; }, 1200)"],
    }).then(
      (started) => {
        store = started;
        return "accepted the contender";
      },
      (error: Error) => error.message,
    );
    expect(result).toBe("The production storefront did not become ready");
    expect(await (await fetch(`http://${HOST}:${address.port}`)).text()).toBe("contender");
  } finally {
    await store?.stop();
    contender.closeAllConnections();
    await new Promise<void>((resolve) => contender.close(() => resolve()));
  }
});
