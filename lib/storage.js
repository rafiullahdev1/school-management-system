/**
 * lib/storage.js
 *
 * Storage provider abstraction — switches between 'local' and 's3' via the
 * STORAGE_PROVIDER environment variable (default: 'local').
 *
 * Local provider
 * ──────────────
 *  Files are stored at ./uploads/<schoolId>/<uuid>.<ext> — project root, NOT
 *  under public/, so every read is gated by /api/files/:id (auth-required).
 *
 * S3 provider  ── ACTIVATE FOR PRODUCTION ──────────────────────────────────
 *  1. Install:  npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
 *  2. Set env:  STORAGE_PROVIDER=s3
 *  3. Set env:  S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 *  4. Optionally set S3_CDN_URL (CloudFront) to skip presigning on every GET
 *  5. Uncomment the s3 section below
 *
 * Key format (both providers): "<schoolId>/<uuid>.<ext>"
 */

import path from 'path';
import fs from 'fs/promises';
import { createReadStream, existsSync } from 'fs';

// ─── Config ───────────────────────────────────────────────────────────────────

export const STORAGE_PROVIDER = process.env.STORAGE_PROVIDER ?? 'local';
export const LOCAL_UPLOADS_ROOT = path.join(process.cwd(), 'uploads');

// ─── Local provider ───────────────────────────────────────────────────────────

const local = {
  resolvePath(key) {
    return path.join(LOCAL_UPLOADS_ROOT, key);
  },

  async deleteFile(key) {
    try {
      await fs.unlink(this.resolvePath(key));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err; // silently ignore "already gone"
    }
  },
};

// ─── S3 provider (commented placeholder) ─────────────────────────────────────
//
// Uncomment everything in this block after installing the AWS SDK.
//
// import { S3Client, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
// import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
//
// const s3Client = new S3Client({
//   region: process.env.AWS_REGION,
//   credentials: {
//     accessKeyId:     process.env.AWS_ACCESS_KEY_ID,
//     secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
//   },
// });
// const S3_BUCKET = process.env.S3_BUCKET;
// const CDN_URL   = process.env.S3_CDN_URL; // optional CloudFront domain

const s3 = {
  async deleteFile(key) {
    // const cmd = new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key });
    // await s3Client.send(cmd);
    throw new Error(
      '[storage] S3 not configured — set STORAGE_PROVIDER=local or activate the S3 section in lib/storage.js'
    );
  },

  async getSignedUrl(key, expiresIn = 300) {
    // if (CDN_URL) return `${CDN_URL}/${key}`;
    // const cmd = new GetObjectCommand({ Bucket: S3_BUCKET, Key: key });
    // return getSignedUrl(s3Client, cmd, { expiresIn });
    throw new Error('[storage] S3 not configured — activate the S3 section in lib/storage.js');
  },
};

// ─── Unified interface ────────────────────────────────────────────────────────

export const storage = {
  /** Active storage backend identifier */
  get provider() {
    return STORAGE_PROVIDER;
  },

  /**
   * Delete a file from the active backend.
   * Silently succeeds if the file is already gone (local only).
   */
  async deleteFile(key) {
    if (STORAGE_PROVIDER === 's3') return s3.deleteFile(key);
    return local.deleteFile(key);
  },

  /**
   * Return a URL that allows reading the file:
   *  local → null  (all access goes through /api/files/:id which streams with auth)
   *  s3    → pre-signed GET URL (default TTL 5 min) or a CloudFront URL
   *
   * @param {string} key
   * @param {number} [expiresIn=300]  seconds (s3 only)
   */
  async getAccessUrl(key, expiresIn = 300) {
    if (STORAGE_PROVIDER === 's3') return s3.getSignedUrl(key, expiresIn);
    return null; // local: routed through /api/files/:id
  },

  /**
   * Resolve the absolute filesystem path for a local storage key.
   * Throws if called when the active provider is not 'local'.
   */
  localPath(key) {
    if (STORAGE_PROVIDER !== 'local') {
      throw new Error('localPath() is only available for the local storage provider');
    }
    return local.resolvePath(key);
  },

  /**
   * Create a Node.js ReadStream for a locally stored file.
   * Throws 404 if the file does not exist on disk.
   */
  createLocalReadStream(key) {
    const abs = local.resolvePath(key);
    if (!existsSync(abs)) {
      const err = new Error('File not found');
      err.status = 404;
      throw err;
    }
    return createReadStream(abs);
  },
};
