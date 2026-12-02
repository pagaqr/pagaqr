import { productionHost, receiverFromEnvironment } from "../src/runtime.js";

let receiver: ReturnType<typeof receiverFromEnvironment> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    const host = productionHost(process.env);
    if (!host || new URL(request.url).hostname !== host) return new Response(null, { status: 404 });
    receiver ??= receiverFromEnvironment(process.env);
    return (await receiver)(request);
  },
};
