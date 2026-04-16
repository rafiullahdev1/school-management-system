/**
 * /api/timetables/[id]
 *
 * GET    — fetch one timetable (fully populated with entries)
 * PATCH  — replace the entries array (identity fields are immutable)
 * DELETE — hard delete
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 *
 * PATCH body: { entries: [{ dayOfWeek, periodIndex, subjectId, teacherId, room? }] }
 * Passing an empty array clears all entries.
 *
 * The service re-runs the full validation pipeline on PATCH:
 *   1. No duplicate (day, period) slots
 *   2. Subjects belong to the timetable's class
 *   3. Teachers are active and in the school
 *   4. No teacher/room collisions with other timetables
 */
import { connectDB } from '@/lib/db';
import { withErrorHandler, getSchoolFilter } from '@/lib/helpers';
import { requireAuth } from '@/middlewares/requireAuth';
import { requireRole } from '@/middlewares/requireRole';
import { validate, updateTimetableSchema } from '@/validators/timetableValidator';
import { getTimetableById, updateTimetable, deleteTimetable } from '@/services/timetableService';

async function handler(req, res) {
  await connectDB();

  const { id } = req.query;
  const filter = getSchoolFilter(req.user, req.query);

  if (req.method === 'GET') {
    const doc = await getTimetableById({ id, filter });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'PATCH') {
    const { entries } = validate(req.body, updateTimetableSchema);
    const doc = await updateTimetable({ id, filter, entries });
    return res.status(200).json({ data: doc });
  }

  if (req.method === 'DELETE') {
    await deleteTimetable({ id, filter });
    return res.status(200).json({ message: 'Timetable deleted successfully' });
  }

  return res.status(405).json({ message: 'Method not allowed' });
}

export default withErrorHandler(requireAuth(requireRole('SUPER_ADMIN', 'SCHOOL_ADMIN')(handler)));
