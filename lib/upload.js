/**
 * lib/upload.js
 *
 * Multer-based upload factory for Next.js API routes.
 *
 * Usage in an API route
 * ─────────────────────
 *
 *   // 1. Disable Next.js body parser (required for multipart uploads)
 *   export const config = { api: { bodyParser: false } };
 *
 *   // 2. Create an uploader once outside the handler (multer is stateless)
 *   const uploader = createUploader({ field: 'photo', types: ['image'] });
 *
 *   async function handler(req, res) {
 *     await uploader(req, res);                          // populates req.file
 *     const result = getUploadResult(req, schoolId);     // { key, originalName, mimeType, size }
 *   }
 *
 * Type groups
 * ───────────
 *  'image'  → image/jpeg, image/png, image/webp
 *  'pdf'    → application/pdf
 *  'any'    → all of the above  (default when types is omitted)
 *
 * Limits
 * ──────
 *  Max file size: 5 MB (UPLOAD_MAX_BYTES).  Exceeding it → 413.
 *  Invalid MIME type → 400.
 *
 * Storage
 * ───────
 *  Files are saved to ./uploads/<schoolId>/<uuid>.<ext>.
 *  For S3 — swap diskStorage for multer memoryStorage, then stream req.file.buffer
 *  to S3 in the route handler after calling uploader().  The key generation below
 *  stays the same.
 */

import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

import { LOCAL_UPLOADS_ROOT } from './storage';

// ─── Constants ────────────────────────────────────────────────────────────────

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const TYPE_MAP = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  pdf: ['application/pdf'],
  any: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
};

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Run a multer (or any Express-style) middleware as a Promise.
 * Maps multer's own errors to HTTP-friendly status codes before rejecting.
 */
function runMiddleware(req, res, fn) {
  return new Promise((resolve, reject) => {
    fn(req, res, (err) => {
      if (!err) return resolve();
      // multer sends a MulterError instance for limit / unexpected-field errors
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      reject(Object.assign(err, { status }));
    });
  });
}

/**
 * Build a multer diskStorage that saves to ./uploads/<schoolId>/<uuid>.<ext>.
 * schoolId is read from req.user at upload time (requireAuth runs before handler).
 */
function buildDiskStorage() {
  return multer.diskStorage({
    destination(req, file, cb) {
      const sid = req.user?.schoolId ?? 'unscoped';
      const dir = path.join(LOCAL_UPLOADS_ROOT, sid);
      fs.mkdirSync(dir, { recursive: true }); // idempotent
      cb(null, dir);
    },
    filename(req, file, cb) {
      // Sanitise the extension: keep only [a-z0-9.] to prevent path traversal
      const ext = path
        .extname(file.originalname)
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, '');
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Create a single-file upload handler for the given field name and type groups.
 *
 * The returned function is async and must be awaited inside the route handler:
 *   await uploader(req, res);
 *
 * @param {{ field?: string, types?: Array<'image'|'pdf'|'any'> }} opts
 * @returns {(req: object, res: object) => Promise<void>}
 */
export function createUploader({ field = 'file', types = ['any'] } = {}) {
  const allowed = [...new Set(types.flatMap((t) => TYPE_MAP[t] ?? []))];

  const fileFilter = (req, file, cb) => {
    if (allowed.includes(file.mimetype)) return cb(null, true);
    cb(
      Object.assign(
        new Error(`Invalid file type "${file.mimetype}". Allowed: ${allowed.join(', ')}`),
        { status: 400 }
      ),
      false
    );
  };

  const instance = multer({
    storage: buildDiskStorage(),
    fileFilter,
    limits: { fileSize: UPLOAD_MAX_BYTES },
  });

  return (req, res) => runMiddleware(req, res, instance.single(field));
}

/**
 * Extract a normalised upload result from req.file after the uploader resolves.
 * Throws 400 if no file was received (field missing or filtered out).
 *
 * @param {object} req       — Next.js / Express request
 * @param {string} schoolId  — used to compute the storage key
 * @returns {{ key: string, originalName: string, mimeType: string, size: number }}
 */
export function getUploadResult(req, schoolId) {
  if (!req.file) {
    const err = new Error(
      'No file provided. Send a multipart/form-data request with the file field.'
    );
    err.status = 400;
    throw err;
  }

  const { filename, originalname, mimetype, size } = req.file;
  const sid = schoolId ?? req.user?.schoolId ?? 'unscoped';
  // key is always relative: <schoolId>/<filename>
  // This same format works as an S3 object key when switching providers.
  const key = `${sid}/${filename}`;

  return { key, originalName: originalname, mimeType: mimetype, size };
}

/**
 * Create a memory-backed uploader for transient files (e.g. CSV imports).
 *
 * Unlike createUploader(), this does NOT write anything to disk.
 * The file content is available as req.file.buffer after the upload.
 *
 * @param {{ field?: string, maxSizeBytes?: number }} opts
 * @returns {(req: object, res: object) => Promise<void>}
 */
export function createMemoryUploader({ field = 'file', maxSizeBytes = 10 * 1024 * 1024 } = {}) {
  const instance = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSizeBytes },
  });
  return (req, res) => runMiddleware(req, res, instance.single(field));
}
