import { receiverFromEnvironment, rejectForeignHost } from "../src/runtime.js";

let receiver: ReturnType<typeof receiverFromEnvironment> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    const rejected = rejectForeignHost(request, process.env);
    if (rejected) return rejected;
    receiver ??= receiverFromEnvironment(process.env);
    return (await receiver)(request);
  },
};
