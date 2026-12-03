import { createPaymentHandlers, methodNotAllowed } from "../../../../../../pagaqr/handlers";
import { payments } from "../../../../../../pagaqr/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = createPaymentHandlers(payments).timeline;
const refuse = methodNotAllowed("GET");
export const HEAD = refuse;
export const POST = refuse;
export const PUT = refuse;
export const PATCH = refuse;
export const DELETE = refuse;
export const OPTIONS = refuse;
