import { assertSafeLogger, type SafeLogger } from "../adapters/logger/index.js";
import {
  createNoticeHandler as buildNoticeHandler,
  type NoticeHandlerDeps as NoticeDeps,
} from "../app/notice-handler.js";

export interface NoticeHandlerDeps extends Omit<NoticeDeps, "logger"> {
  readonly logger: SafeLogger;
}

export function createNoticeHandler(deps: NoticeHandlerDeps) {
  assertSafeLogger(deps.logger);
  return buildNoticeHandler(deps);
}
