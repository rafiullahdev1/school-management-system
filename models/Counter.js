/**
 * models/Counter.js
 *
 * Atomic per-school-per-year sequence counter used for auto-generating
 * admission numbers.
 *
 * Each document tracks the last-used sequence value for a (schoolId, year)
 * pair. The $inc in findOneAndUpdate is atomic — safe for concurrent requests.
 *
 * Example document:
 *   { _id: { schoolId: ObjectId('...'), year: 2025 }, seq: 42 }
 *
 * Usage:
 *   import { nextAdmissionNo } from '@/lib/admission';
 *   const admissionNo = await nextAdmissionNo(schoolId);  // → "ADM-2025-0043"
 */
import mongoose from 'mongoose';

const CounterSchema = new mongoose.Schema({
  _id: {
    schoolId: { type: mongoose.Schema.Types.ObjectId, required: true },
    year: { type: Number, required: true },
  },
  seq: { type: Number, default: 0 },
});

export default mongoose.models.Counter ?? mongoose.model('Counter', CounterSchema);
