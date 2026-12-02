import { receiverFromEnvironment } from "../src/runtime.js";

let receiver: ReturnType<typeof receiverFromEnvironment> | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    receiver ??= receiverFromEnvironment(process.env);
    return (await receiver)(request);
  },
};
