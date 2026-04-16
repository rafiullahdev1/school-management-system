/**
 * lib/admission.js
 *
 * Generates the next unique admission number for a school.
 *
 * Format:  ADM-{YYYY}-{NNNN}
 * Example: ADM-2025-0001, ADM-2025-0042, ADM-2026-0001
 *
 * Counter resets to 1 each calendar year per school.
 * The $inc operation is atomic — concurrent enrolments never produce duplicates.
 */
import Counter from '@/models/Counter';

/**
 * @param {string|import('mongoose').Types.ObjectId} schoolId
 * @returns {Promise<string>} e.g. "ADM-2025-0001"
 */
export async function nextAdmissionNo(schoolId) {
  const year = new Date().getFullYear();

  const counter = await Counter.findOneAndUpdate(
    { _id: { schoolId, year } },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );

  const seq = String(counter.seq).padStart(4, '0');
  return `ADM-${year}-${seq}`;
}
