/**
 * /timetable/manage
 * Timetable builder — create and edit weekly schedules.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import Modal from '@/components/ui/Modal';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DAY_LABELS = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
};
const MAX_PERIODS = 10;

function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg text-sm font-medium ${
        toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-green-600 text-white'
      }`}
    >
      {toast.msg}
    </div>
  );
}

export default function TimetableManagePage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [schools, setSchools] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);

  const [sel, setSel] = useState({ schoolId: '', academicYearId: '', classId: '', sectionId: '' });

  const [timetable, setTimetable] = useState(null); // loaded doc or null
  const [entries, setEntries] = useState([]); // working copy
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState('');

  // Period entry modal
  const [slotModal, setSlotModal] = useState(null); // { day, period } | null
  const [slotForm, setSlotForm] = useState({});
  const [slotErr, setSlotErr] = useState('');

  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Lookup tables ────────────────────────────────────────────────────────────
  useEffect(() => {
    const reqs = [
      apiClient.get('/academic-years?limit=100'),
      apiClient.get('/subjects?limit=200'),
      apiClient.get('/teachers?limit=200'),
    ];
    if (isSuperAdmin) reqs.push(apiClient.get('/schools?limit=100'));
    else {
      reqs.push(Promise.resolve(null));
      // load classes/sections immediately (school is in JWT)
      reqs.push(apiClient.get('/classes?limit=100'));
      reqs.push(apiClient.get('/sections?limit=200'));
    }

    Promise.all(reqs).then(([yr, sub, tch, sc, cl, sec]) => {
      setAcademicYears(yr.data.data ?? []);
      setSubjects(sub.data.data ?? []);
      setTeachers(tch.data.data ?? []);
      if (sc) setSchools(sc.data.data ?? []);
      if (cl) setClasses(cl.data.data ?? []);
      if (sec) setAllSections(sec.data.data ?? []);
    });
  }, [isSuperAdmin]);

  // For SUPER_ADMIN: reload classes/sections when school changes
  useEffect(() => {
    if (!isSuperAdmin || !sel.schoolId) return;
    const q = `?schoolId=${sel.schoolId}&limit=100`;
    Promise.all([
      apiClient.get(`/classes${q}`),
      apiClient.get(`/sections${q}`),
      apiClient.get(`/academic-years${q}`),
    ]).then(([c, s, a]) => {
      setClasses(c.data.data ?? []);
      setAllSections(s.data.data ?? []);
      setAcademicYears(a.data.data ?? []);
      setSel((p) => ({ ...p, academicYearId: '', classId: '', sectionId: '' }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.schoolId]);

  const sections = allSections.filter((s) => (s.classId?._id ?? s.classId) === sel.classId);

  const setField = (k, v) => {
    setSel((p) => {
      const next = { ...p, [k]: v };
      if (k === 'classId') next.sectionId = '';
      return next;
    });
    setTimetable(null);
    setEntries([]);
    setIsDirty(false);
    setError('');
  };

  const canLoad = sel.academicYearId && sel.classId && sel.sectionId;

  // ── Load timetable ───────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!canLoad) return;
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({
        classId: sel.classId,
        sectionId: sel.sectionId,
        academicYearId: sel.academicYearId,
      });
      const { data } = await apiClient.get(`/timetables/by-class?${p}`);
      setTimetable(data.data ?? null);
      setEntries(data.data?.entries ?? []);
    } catch (e) {
      if (e.response?.status === 404) {
        setTimetable(null);
        setEntries([]);
      } else setError(e.response?.data?.message || 'Failed to load');
    } finally {
      setLoading(false);
      setIsDirty(false);
    }
  }, [sel.academicYearId, sel.classId, sel.sectionId, canLoad]);

  useEffect(() => {
    if (canLoad) load();
  }, [sel.classId, sel.sectionId, sel.academicYearId]);

  // ── Grid helpers ─────────────────────────────────────────────────────────────
  const grid = {};
  entries.forEach((e) => {
    grid[`${e.dayOfWeek}-${e.periodIndex}`] = e;
  });

  const periods = Array.from({ length: MAX_PERIODS }, (_, i) => i + 1);

  // ── Slot modal ───────────────────────────────────────────────────────────────
  const openSlot = (day, period) => {
    const existing = grid[`${day}-${period}`];
    setSlotForm(
      existing
        ? {
            subjectId: existing.subjectId?._id ?? existing.subjectId ?? '',
            teacherId: existing.teacherId?._id ?? existing.teacherId ?? '',
            room: existing.room ?? '',
          }
        : { subjectId: '', teacherId: '', room: '' }
    );
    setSlotErr('');
    setSlotModal({ day, period });
  };

  const clearSlot = (day, period) => {
    setEntries((prev) => prev.filter((e) => !(e.dayOfWeek === day && e.periodIndex === period)));
    setIsDirty(true);
  };

  const saveSlot = () => {
    if (!slotForm.subjectId || !slotForm.teacherId) {
      setSlotErr('Subject and teacher are required');
      return;
    }
    const { day, period } = slotModal;
    const entry = {
      dayOfWeek: day,
      periodIndex: period,
      subjectId: slotForm.subjectId,
      teacherId: slotForm.teacherId,
      ...(slotForm.room?.trim() ? { room: slotForm.room.trim() } : {}),
    };
    setEntries((prev) => {
      const filtered = prev.filter((e) => !(e.dayOfWeek === day && e.periodIndex === period));
      return [...filtered, entry];
    });
    setIsDirty(true);
    setSlotModal(null);
  };

  // ── Save timetable ───────────────────────────────────────────────────────────
  const saveTimetable = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = entries.map((e) => ({
        dayOfWeek: e.dayOfWeek,
        periodIndex: e.periodIndex,
        subjectId: e.subjectId?._id ?? e.subjectId,
        teacherId: e.teacherId?._id ?? e.teacherId,
        ...(e.room ? { room: e.room } : {}),
      }));

      if (timetable?._id) {
        await apiClient.patch(`/timetables/${timetable._id}`, { entries: payload });
        showToast('Timetable saved');
      } else {
        const body = {
          academicYearId: sel.academicYearId,
          classId: sel.classId,
          sectionId: sel.sectionId,
          entries: payload,
          ...(isSuperAdmin ? { schoolId: sel.schoolId } : {}),
        };
        const { data } = await apiClient.post('/timetables', body);
        setTimetable(data.data);
        showToast('Timetable created');
      }
      setIsDirty(false);
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const subjectName = (id) => subjects.find((s) => s._id === id || s._id === id?._id)?.name ?? id;
  const teacherName = (id) =>
    teachers.find((t) => t._id === id || t._id === id?._id)?.fullName ?? id;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Timetable Builder</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Click any cell to assign a subject and teacher
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/timetable" className="btn-secondary text-sm">
            View Timetables
          </a>
          {canLoad && (
            <button
              className={`btn-primary text-sm ${!isDirty ? 'opacity-50 cursor-not-allowed' : ''}`}
              onClick={saveTimetable}
              disabled={!isDirty || saving}
            >
              {saving ? 'Saving…' : timetable ? 'Save Changes' : 'Create Timetable'}
            </button>
          )}
        </div>
      </div>

      {/* Selectors */}
      <div className="card mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {isSuperAdmin && (
          <div>
            <label className="label">School</label>
            <select
              className="input w-full"
              value={sel.schoolId}
              onChange={(e) => setField('schoolId', e.target.value)}
            >
              <option value="">Select school</option>
              {schools.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label">Academic Year</label>
          <select
            className="input w-full"
            value={sel.academicYearId}
            onChange={(e) => setField('academicYearId', e.target.value)}
          >
            <option value="">Select year</option>
            {academicYears.map((a) => (
              <option key={a._id} value={a._id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Class</label>
          <select
            className="input w-full"
            value={sel.classId}
            onChange={(e) => setField('classId', e.target.value)}
          >
            <option value="">Select class</option>
            {classes.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Section</label>
          <select
            className="input w-full"
            value={sel.sectionId}
            onChange={(e) => setField('sectionId', e.target.value)}
            disabled={!sel.classId}
          >
            <option value="">{sel.classId ? 'Select section' : 'Choose class first'}</option>
            {sections.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}
      {isDirty && (
        <div className="mb-4 text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
          You have unsaved changes — click "Save Changes" to persist.
        </div>
      )}

      {!canLoad ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          Select academic year, class, and section to start building.
        </div>
      ) : loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="min-w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className="px-3 py-3 bg-gray-50 border border-gray-200 text-left text-xs font-semibold text-gray-500 w-16">
                  Period
                </th>
                {DAYS.map((d) => (
                  <th
                    key={d}
                    className="px-3 py-3 bg-gray-50 border border-gray-200 text-center text-xs font-semibold text-gray-600 min-w-[140px]"
                  >
                    {DAY_LABELS[d]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period}>
                  <td className="px-3 py-2 border border-gray-200 text-center font-medium text-gray-500 bg-gray-50 text-xs">
                    P{period}
                  </td>
                  {DAYS.map((day) => {
                    const entry = grid[`${day}-${period}`];
                    return (
                      <td key={day} className="border border-gray-200 p-0">
                        {entry ? (
                          <div
                            className="relative group bg-blue-50 hover:bg-blue-100 transition-colors p-2 min-h-[56px] cursor-pointer"
                            onClick={() => openSlot(day, period)}
                          >
                            <p className="text-xs font-semibold text-blue-900 leading-tight">
                              {subjectName(entry.subjectId)}
                            </p>
                            <p className="text-xs text-blue-600 mt-0.5">
                              {teacherName(entry.teacherId)}
                            </p>
                            {entry.room && <p className="text-xs text-blue-400">{entry.room}</p>}
                            <button
                              className="absolute top-1 right-1 text-blue-300 hover:text-red-500 opacity-0 group-hover:opacity-100 text-base leading-none"
                              onClick={(e) => {
                                e.stopPropagation();
                                clearSlot(day, period);
                              }}
                              title="Remove"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            className="w-full min-h-[56px] p-2 text-gray-300 hover:bg-gray-50 hover:text-gray-400 transition-colors text-xs text-center"
                            onClick={() => openSlot(day, period)}
                          >
                            + Add
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Slot modal */}
      <Modal
        open={!!slotModal}
        onClose={() => setSlotModal(null)}
        title={slotModal ? `${DAY_LABELS[slotModal.day]} — Period ${slotModal.period}` : ''}
      >
        {slotErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {slotErr}
          </div>
        )}
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Subject <span className="text-red-500">*</span>
            </label>
            <select
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={slotForm.subjectId ?? ''}
              onChange={(e) => setSlotForm((p) => ({ ...p, subjectId: e.target.value }))}
            >
              <option value="">— Select subject —</option>
              {subjects.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Teacher <span className="text-red-500">*</span>
            </label>
            <select
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={slotForm.teacherId ?? ''}
              onChange={(e) => setSlotForm((p) => ({ ...p, teacherId: e.target.value }))}
            >
              <option value="">— Select teacher —</option>
              {teachers.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Room (optional)</label>
            <input
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Room 101, Lab A"
              value={slotForm.room ?? ''}
              onChange={(e) => setSlotForm((p) => ({ ...p, room: e.target.value }))}
            />
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={() => setSlotModal(null)}>
            Cancel
          </button>
          <button className="btn-primary" onClick={saveSlot}>
            Assign
          </button>
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({ roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] })();
