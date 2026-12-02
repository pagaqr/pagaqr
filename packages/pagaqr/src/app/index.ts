// Orchestration and full-journey factories (imperative shell).
export { createPagaqr, PagaqrStartupError, type CreatePagaqrDeps } from "../composition/pagaqr.js";
export { createNoticeHandler, type NoticeHandlerDeps } from "../composition/notice.js";
export { DEFAULT_LIMITS, type PagaqrLimits, type RateLimit } from "./create-pagaqr.js";
export { toEvidence } from "./evidence.js";
export type { NoticeGateway, NoticePersistence, NoticeRequest, NoticeResponse } from "./notice-handler.js";
