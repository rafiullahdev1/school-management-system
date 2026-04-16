/**
 * /timetable
 *
 * Weekly timetable viewer.
 * Select class + section + academic year → display grid (periods × days).
 *
 * Access: all authenticated roles
 */

import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';

// ─── Constants ────────────────────────────────────────────────────────────────

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// dayOfWeek: 1 = Monday … 6 = Saturday
function dayIndex(d) {
  return d - 1;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function TimetablePage({ user }) {
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);

  const [sel, setSel] = useState({ classId: '', sectionId: '', academicYearId: '' });
  const [timetable, setTimetable] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isAdmin = ['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(user?.role);

  useEffect(() => {
    Promise.all([
      apiClient.get('/classes'),
      apiClient.get('/sections'),
      apiClient.get('/academic-years'),
    ]).then(([c, s, a]) => {
      setClasses(c.data.data ?? []);
      setAllSections(s.data.data ?? []);
      setAcademicYears(a.data.data ?? []);
    });
  }, []);

  const sections = allSections.filter((s) => (s.classId?._id ?? s.classId) === sel.classId);

  const setField = (k, v) => {
    setSel((f) => {
      const next = { ...f, [k]: v };
      if (k === 'classId') next.sectionId = '';
      return next;
    });
    setTimetable(null);
    setError('');
  };

  const canLoad = sel.classId && sel.sectionId && sel.academicYearId;

  const load = async () => {
    if (!canLoad) return;
    setLoading(true);
    setError('');
    setTimetable(null);
    try {
      const p = new URLSearchParams({
        classId: sel.classId,
        sectionId: sel.sectionId,
        academicYearId: sel.academicYearId,
      });
      const { data } = await apiClient.get(`/timetables/by-class?${p}`);
      setTimetable(data.data ?? null);
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Failed to load timetable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canLoad) load();
  }, [sel.classId, sel.sectionId, sel.academicYearId]);

  // Build grid: periods 1-8, days 1-6
  const grid = {};
  if (timetable?.entries) {
    timetable.entries.forEach((entry) => {
      const key = `${entry.dayOfWeek}-${entry.periodIndex}`;
      grid[key] = entry;
    });
  }

  const maxPeriod = timetable?.entries?.length
    ? Math.max(...timetable.entries.map((e) => e.periodIndex), 8)
    : 8;

  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Timetable</h1>
          <p className="text-sm text-gray-500 mt-0.5">Weekly class schedule</p>
        </div>
        {isAdmin && timetable && (
          <a href="/timetable/manage" className="btn-secondary text-sm">
            Manage Timetables
          </a>
        )}
      </div>

      {/* Selectors */}
      <div className="card mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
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

      {/* Grid */}
      {!canLoad ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          Select academic year, class and section to view the timetable.
        </div>
      ) : loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading timetable…</div>
      ) : error ? (
        <div className="card py-16 text-center text-red-500 text-sm">{error}</div>
      ) : !timetable ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No timetable found</p>
          <p className="text-sm text-gray-400 mt-1">
            {isAdmin
              ? 'Create a timetable for this class/section via the Manage Timetables page.'
              : 'No timetable has been set up for this class yet.'}
          </p>
        </div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="min-w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className="px-3 py-3 bg-gray-50 border border-gray-200 text-left text-xs font-semibold text-gray-500 w-20">
                  Period
                </th>
                {DAYS.map((day, i) => (
                  <th
                    key={day}
                    className="px-3 py-3 bg-gray-50 border border-gray-200 text-center text-xs font-semibold text-gray-600 min-w-[130px]"
                  >
                    <span className="hidden sm:block">{day}</span>
                    <span className="sm:hidden">{DAY_SHORT[i]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period} className="hover:bg-gray-50">
                  <td className="px-3 py-3 border border-gray-200 text-center font-medium text-gray-500 bg-gray-50 text-xs">
                    P{period}
                  </td>
                  {DAYS.map((_, di) => {
                    const dayNum = di + 1;
                    const entry = grid[`${dayNum}-${period}`];
                    return (
                      <td key={dayNum} className="px-3 py-2 border border-gray-200 align-top">
                        {entry ? (
                          <div className="text-center">
                            <p className="font-semibold text-gray-900 text-xs leading-tight">
                              {entry.subjectId?.name ?? '—'}
                            </p>
                            <p className="text-gray-400 text-xs mt-0.5">
                              {entry.teacherId?.fullName ?? ''}
                            </p>
                            {entry.room && <p className="text-gray-300 text-xs">{entry.room}</p>}
                          </div>
                        ) : (
                          <div className="text-center text-gray-200 text-xs">—</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Legend */}
          <div className="px-4 py-3 border-t border-gray-100 text-xs text-gray-400 flex gap-4">
            <span>
              Class: <strong className="text-gray-600">{timetable.classId?.name}</strong>
            </span>
            <span>
              Section: <strong className="text-gray-600">{timetable.sectionId?.name}</strong>
            </span>
            <span>{timetable.entries?.length ?? 0} periods scheduled</span>
          </div>
        </div>
      )}
    </div>
  );
}

export const getServerSideProps = withAuthPage({ roles: [] })();
