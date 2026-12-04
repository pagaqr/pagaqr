import { assertSafeLogger, type SafeLogger } from "../adapters/logger/index.js";
import {
  createNoticeHandler as buildNoticeHandler,
  createQueuedNoticeHandler as buildQueuedNoticeHandler,
  type NoticeQueuePort,
  type NoticeHandlerDeps as NoticeDeps,
} from "../app/notice-handler.js";

export interface NoticeHandlerDeps extends Omit<NoticeDeps, "logger"> {
  readonly logger: SafeLogger;
}

export function createNoticeHandler(deps: NoticeHandlerDeps) {
  assertSafeLogger(deps.logger);
  return buildNoticeHandler(deps);
}

export function createQueuedNoticeHandler(deps: NoticeHandlerDeps, queue: NoticeQueuePort) {
  assertSafeLogger(deps.logger);
  return buildQueuedNoticeHandler(deps, queue);
}
