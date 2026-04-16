/**
 * GET    /api/files/:id  — Secure file access
 * DELETE /api/files/:id  — Delete a file
 *
 * Secure file access (GET)
 * ─────────────────────────
 *  Verifies the requesting user belongs to the same school as the file before
 *  serving it.  SUPER_ADMIN may access any file.
 *
 *  Local provider:  streams the file from ./uploads/ with the correct headers.
 *  S3 provider:     generates a short-lived pre-signed URL and redirects (302).
 *
 * File deletion (DELETE)
 * ───────────────────────
 *  1. Soft-deletes the Upload metadata record (isDeleted: true).
 *  2. Deletes the physical file from storage (fire-and-forget).
 *  3. Clears the URL on the linked model document so the app no longer
 *     references a file that no longer exists.
 *
 * Access
 * ──────
 *  GET:    any authenticated user scoped to the file's school
 *  DELETE: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION | ACCOUNTANT
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { storage } from '@/lib/storage';
import Upload from '@/models/Upload';
import mongoose from 'mongoose';

const DELETE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION', 'ACCOUNTANT'];

// Content-Type → download extension (for Content-Disposition on PDFs)
const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Invalid file id', code: 'BAD_REQUEST' });
  }

  const upload = await Upload.findOne({ _id: id, isDeleted: false }).lean();
  if (!upload) {
    return res.status(404).json({ message: 'File not found', code: 'NOT_FOUND' });
  }

  // ── School-scope guard ─────────────────────────────────────────────────────
  // SUPER_ADMIN has cross-school access; all other roles must share the school.
  if (
    req.user.role !== 'SUPER_ADMIN' &&
    upload.schoolId?.toString() !== req.user.schoolId?.toString()
  ) {
    return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
  }

  // ── GET ────────────────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    if (storage.provider === 's3') {
      // Generate a 5-minute presigned URL and let the client fetch directly.
      // Cache-Control must stay under the signed URL TTL.
      const signedUrl = await storage.getAccessUrl(upload.key, 300);
      res.setHeader('Cache-Control', 'private, max-age=240');
      return res.redirect(302, signedUrl);
    }

    // Local provider — stream file from disk
    let stream;
    try {
      stream = storage.createLocalReadStream(upload.key);
    } catch {
      return res.status(404).json({ message: 'File not found on disk', code: 'NOT_FOUND' });
    }

    const contentType = upload.mimeType ?? 'application/octet-stream';
    const ext = MIME_EXT[contentType] ?? 'bin';
    // Images render inline; PDFs and binaries trigger a download
    const disposition = contentType.startsWith('image/')
      ? 'inline'
      : `attachment; filename="${upload.originalName ?? `file.${ext}`}"`;

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', disposition);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    stream.pipe(res);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error reading file', code: 'STREAM_ERROR' });
      }
    });
    return;
  }

  // ── DELETE ─────────────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    if (!DELETE_ROLES.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden', code: 'FORBIDDEN' });
    }

    // 1. Soft-delete the metadata record
    await Upload.findByIdAndUpdate(id, {
      $set: { isDeleted: true, deletedAt: new Date() },
    });

    // 2. Remove the physical file (non-fatal — log and continue)
    storage.deleteFile(upload.key).catch((err) => {
      console.error('[files] Physical delete failed for key', upload.key, err.message);
    });

    // 3. Clear the URL on the linked model so references don't dangle
    if (upload.linkedModel && upload.linkedId && upload.fieldName) {
      const Model = mongoose.models[upload.linkedModel];
      if (Model) {
        Model.findByIdAndUpdate(upload.linkedId, {
          $unset: { [upload.fieldName]: '' },
        }).catch(() => {}); // fire-and-forget; non-fatal
      }
    }

    return res.status(200).json({ message: 'File deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

// requireAuth is the only wrapping middleware.
// GET is open to any school-matching role; DELETE role check is inline above.
export default withErrorHandler(requireAuth(handler));
