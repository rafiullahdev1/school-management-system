/**
 * lib/withTransaction.js
 *
 * Thin wrapper around Mongoose's session.withTransaction() that handles
 * session lifecycle automatically:
 *   1. Opens a client session
 *   2. Starts a transaction and runs the callback
 *   3. Commits on success / aborts on throw
 *   4. Always closes the session (finally block)
 *
 * Replica-set requirement
 * ────────────────────────
 *  MongoDB multi-document transactions require a replica set (or mongos).
 *  Atlas and Atlas Local always qualify. A plain standalone `mongod` throws:
 *    "Transaction numbers are only allowed on a replica set member or mongos"
 *
 *  When that error is detected this wrapper automatically falls back to
 *  running the same callback WITHOUT a session (session = null).  Mongoose
 *  silently ignores null sessions so all the same Model calls work — just
 *  without ACID atomicity.  This is acceptable for local development;
 *  production should always use a replica set or Atlas.
 *
 *  Safety note: the MongoDB driver starts the transaction BEFORE invoking
 *  the callback, so when the "no replica set" error fires the callback has
 *  NOT yet run — making the no-session fallback safe (no partial writes to
 *  undo).
 *
 * Retry semantics
 * ───────────────
 *  session.withTransaction() automatically retries the entire callback on
 *  transient errors (WriteConflict code 112, NoSuchTransaction code 251).
 *  Business-logic errors (400 / 409) propagate immediately.
 *
 * Usage
 * ─────
 *   const result = await withTransaction(async (session) => {
 *     const [doc] = await Model.create([data], { session });
 *     await Other.findByIdAndUpdate(id, updates, { session });
 *     return doc._id;
 *   });
 *
 * Rules for the callback
 * ──────────────────────
 *  • Pass { session } to EVERY Model operation inside the callback.
 *  • Use array syntax for create: Model.create([doc], { session })
 *  • Do NOT perform post-commit side-effects inside the callback.
 */
import mongoose from 'mongoose';

/**
 * Returns true for the "transactions require a replica set" family of errors.
 * These are thrown by a standalone mongod before the callback ever runs.
 */
function isNoReplicaSetError(err) {
  const msg = err?.message ?? '';
  const code = err?.code;
  return (
    code === 20 || // IllegalOperation
    msg.includes('Transaction numbers are only allowed') ||
    msg.includes('replica set') ||
    msg.includes('mongos')
  );
}

/**
 * Run `fn` inside a MongoDB session transaction.
 * Falls back to a non-transactional run on standalone mongod instances.
 *
 * @template T
 * @param {(session: import('mongoose').ClientSession | null) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session));
  } catch (err) {
    // Standalone mongod — callback was never invoked, safe to retry without session.
    if (isNoReplicaSetError(err)) {
      return fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
