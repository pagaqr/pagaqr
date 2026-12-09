/**
 * The waits of every pool the store serves requests with: opening a connection, a statement, a lock, and the
 * client's own wait for an answer. statement_timeout is enforced by the server, so a database that stops
 * answering on an open connection never sends it; query_timeout bounds that wait from this side. A timed-out
 * client is discarded by the pool, and a late answer is ignored rather than read by the next query.
 * Both the order pool and the payments pool take these, so they never drift apart.
 */
export const STORE_POOL_LIMITS = {
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  lock_timeout: 5_000,
  query_timeout: 15_000,
} as const;
