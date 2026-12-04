import { receiveCspReport } from "../../../../store/csp-reports";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return receiveCspReport(request);
}
