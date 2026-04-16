/**
 * lib/db.js
 *
 * Mongoose connection helper with a three-layer guard:
 *
 *   Layer 1 — readyState check
 *     mongoose.connection.readyState === 1 means a live socket already exists
 *     (common in warm serverless containers). Return immediately, no work needed.
 *
 *   Layer 2 — module-level cache (global.mongoose.conn)
 *     Next.js hot-reload re-evaluates modules but does NOT reset `global`.
 *     Storing the resolved connection on `global` means the second+ request in
 *     dev mode reuses the same TCP connection instead of opening a new one.
 *
 *   Layer 3 — in-flight promise deduplication (global.mongoose.promise)
 *     If two requests arrive simultaneously before the first connect() resolves,
 *     both await the same promise rather than racing to create two connections.
 *
 * Usage (inside any API route or server-side function):
 *   import { connectDB } from '@/lib/db';
 *   await connectDB();
 */
import mongoose from 'mongoose';

// ─── Global cache ────────────────────────────────────────────────────────────
// Using `global` (not module-level `let`) is critical: Next.js hot-reload
// discards module state but keeps `global` alive across reloads.

/** @type {{ conn: import('mongoose').Mongoose | null, promise: Promise<import('mongoose').Mongoose> | null }} */
const cached = global.mongoose ?? (global.mongoose = { conn: null, promise: null });

// ─── Dev-mode connection logging (attach once) ────────────────────────────────
if (process.env.NODE_ENV === 'development' && !global.__mongooseEventsAttached) {
  global.__mongooseEventsAttached = true;
  mongoose.connection.on('connected', () =>
    console.warn('[mongoose] connected to', mongoose.connection.host)
  );
  mongoose.connection.on('disconnected', () => console.warn('[mongoose] disconnected'));
  mongoose.connection.on('error', (err) =>
    console.error('[mongoose] connection error:', err.message)
  );
}

// ─── connectDB ───────────────────────────────────────────────────────────────

/**
 * Ensure a Mongoose connection is open and return the Mongoose instance.
 * Safe to call on every request — subsequent calls are near-zero cost.
 *
 * @returns {Promise<import('mongoose').Mongoose>}
 */
export async function connectDB() {
  // Resolve URI here (not at module scope) so the module can be safely
  // imported during `next build` without requiring the env var to be set.
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Missing environment variable: MONGODB_URI — add it to .env.local');
  }

  // Layer 1: socket already live (warm container or previous request in same process)
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  // Layer 2: connection was established earlier and stored in the global cache
  if (cached.conn) {
    return cached.conn;
  }

  // Layer 3: no connection yet — create one and cache the promise so that
  // concurrent requests share it instead of spawning multiple connections.
  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, {
      // Don't queue operations if disconnected; surface errors immediately.
      bufferCommands: false,
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    // Clear the stale promise so the next call can attempt a fresh connection.
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}
