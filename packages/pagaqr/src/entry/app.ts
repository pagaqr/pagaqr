// Public server entry for composition and the orchestration types.
export { createPagaqr, PagaqrStartupError, type CreatePagaqrDeps } from "../composition/pagaqr.js";
export {
  createNoticeHandler,
  createQueuedNoticeHandler,
  type NoticeHandlerDeps,
} from "../composition/notice.js";
export { DEFAULT_LIMITS, type PagaqrLimits, type RateLimit } from "../app/create-pagaqr.js";
export { toEvidence } from "../app/evidence.js";
export type {
  AuthenticatedNoticeWork,
  NoticeQueuePort,
  NoticeGateway,
  NoticePersistence,
  NoticeRequest,
  NoticeResponse,
} from "../app/notice-handler.js";
