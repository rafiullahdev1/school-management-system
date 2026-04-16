/**
 * POST /api/students/:id/photo
 *
 * Upload or replace the profile photo for a student.
 *
 * Content-Type: multipart/form-data
 * Field name:   photo
 * Accepted:     image/jpeg, image/png, image/webp
 * Max size:     5 MB
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 *
 * Workflow
 * ────────
 *  1. Run multer  — saves the file to ./uploads/<schoolId>/<uuid>.<ext>
 *  2. Verify the student exists and belongs to this school.
 *     If not → delete the orphaned file and return 404.
 *  3. Create an Upload metadata document.
 *  4. Build the photoUrl:
 *       local → /api/files/<uploadId>  (auth-gated streaming)
 *       s3    → CDN/presigned URL
 *  5. Update student.photoUrl with the new URL.
 *  6. Soft-delete the previous Upload record (if any) and remove its
 *     physical file — keeps storage clean on every re-upload.
 *
 * Response 201: { data: { upload: {...}, student: {...} } }
 *
 * Errors:
 *   400  — no file / invalid MIME type
 *   404  — student not found
 *   413  — file exceeds 5 MB
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilterAny } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { createUploader, getUploadResult } from '@/lib/upload';
import { storage, STORAGE_PROVIDER } from '@/lib/storage';
import Upload from '@/models/Upload';
import Student from '@/models/Student';

// ── Disable Next.js body parser — multer reads the raw multipart stream ────────
export const config = { api: { bodyParser: false } };

// Re-use a single instance (multer internals are request-stateless)
const uploader = createUploader({ field: 'photo', types: ['image'] });

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  await connectDB();

  // ── 1. Parse upload ────────────────────────────────────────────────────────
  await uploader(req, res); // saves file → populates req.file
  const { key, originalName, mimeType, size } = getUploadResult(req, req.user.schoolId);

  // ── 2. Verify student ──────────────────────────────────────────────────────
  const { id } = req.query;
  const schoolFilter = getSchoolFilterAny(req.user, req.query);

  const student = await Student.findOne({ _id: id, ...schoolFilter, isDeleted: false })
    .select('_id photoUrl schoolId')
    .lean();

  if (!student) {
    // Clean up the orphaned file before sending the 404
    storage.deleteFile(key).catch(() => {});
    return res.status(404).json({ message: 'Student not found', code: 'NOT_FOUND' });
  }

  // ── 3. Create Upload metadata ──────────────────────────────────────────────
  const uploadDoc = await Upload.create({
    schoolId: student.schoolId,
    uploadedBy: req.user.sub,
    key,
    url: null, // filled in below for S3 provider
    storageProvider: STORAGE_PROVIDER,
    originalName,
    mimeType,
    size,
    linkedModel: 'Student',
    linkedId: student._id,
    fieldName: 'photoUrl',
  });

  // ── 4. Build photoUrl ──────────────────────────────────────────────────────
  //  local → auth-gated streaming endpoint
  //  s3    → direct CDN/presigned URL (no server-side proxy needed)
  let photoUrl;
  if (STORAGE_PROVIDER === 'local') {
    photoUrl = `/api/files/${uploadDoc._id}`;
  } else {
    photoUrl = await storage.getAccessUrl(key);
    // Persist the resolved URL on the Upload doc for S3 (stable CDN URL)
    await Upload.findByIdAndUpdate(uploadDoc._id, { $set: { url: photoUrl } });
  }

  // ── 5. Update student ──────────────────────────────────────────────────────
  const updatedStudent = await Student.findByIdAndUpdate(
    student._id,
    { $set: { photoUrl } },
    { new: true }
  )
    .select('_id fullName admissionNo photoUrl')
    .lean();

  // ── 6. Clean up previous photo ────────────────────────────────────────────
  //  Find the Upload record that was previously serving student.photoUrl and
  //  retire it.  Both operations are fire-and-forget — a failure here does not
  //  break the response, and a cleanup job can reconcile orphaned records later.
  if (student.photoUrl) {
    Upload.findOne({
      linkedModel: 'Student',
      linkedId: student._id,
      fieldName: 'photoUrl',
      isDeleted: false,
      _id: { $ne: uploadDoc._id }, // exclude the doc we just created
    })
      .lean()
      .then((old) => {
        if (!old) return;
        return Promise.all([
          Upload.findByIdAndUpdate(old._id, { $set: { isDeleted: true, deletedAt: new Date() } }),
          storage.deleteFile(old.key).catch(() => {}),
        ]);
      })
      .catch(() => {});
  }

  return res.status(201).json({
    data: {
      upload: {
        _id: uploadDoc._id,
        url: photoUrl,
        originalName: uploadDoc.originalName,
        mimeType: uploadDoc.mimeType,
        size: uploadDoc.size,
      },
      student: updatedStudent,
    },
  });
}

export default withErrorHandler(
  requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION')(handler))
);
