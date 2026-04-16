/**
 * /attendance
 *
 * Two tabs:
 *  "Mark Attendance" — select class + section + date, mark each student
 *  "History"         — filter and browse past records
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'LEAVE'];
const STATUS_CLR = {
  PRESENT: 'bg-green-100  text-green-700  border-green-200',
  ABSENT: 'bg-red-100    text-red-700    border-red-200',
  LATE: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  LEAVE: 'bg-blue-100   text-blue-700   border-blue-200',
};
const STATUS_BADGE = {
  PRESENT: 'bg-green-100 text-green-700',
  ABSENT: 'bg-red-100   text-red-700',
  LATE: 'bg-yellow-100 text-yellow-700',
  LEAVE: 'bg-blue-100   text-blue-700',
};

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

function today() {
  return new Date().toISOString().slice(0, 10);
}

// ─── Mark Attendance Tab ──────────────────────────────────────────────────────

function MarkTab({ showToast }) {
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [students, setStudents] = useState([]);

  const [sel, setSel] = useState({ academicYearId: '', classId: '', sectionId: '', date: today() });
  const [records, setRecords] = useState({}); // studentId → { status, note }
  const [existing, setExisting] = useState(null); // existing attendance doc if any
  const [loadingSt, setLoadingSt] = useState(false);
  const [saving, setSaving] = useState(false);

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
    setStudents([]);
    setRecords({});
    setExisting(null);
  };

  const canLoad = sel.academicYearId && sel.classId && sel.sectionId && sel.date;

  const loadStudents = useCallback(async () => {
    if (!canLoad) return;
    setLoadingSt(true);
    try {
      // Fetch students
      const sRes = await apiClient.get(
        `/students?classId=${sel.classId}&sectionId=${sel.sectionId}`
      );
      const list = sRes.data.data ?? [];
      setStudents(list);

      // Check if attendance already exists for this date
      const aRes = await apiClient.get(
        `/attendance?classId=${sel.classId}&sectionId=${sel.sectionId}&date=${sel.date}`
      );
      const docs = aRes.data.data ?? [];
      const doc = docs.find((d) => d.date?.slice(0, 10) === sel.date);

      if (doc) {
        setExisting(doc);
        const map = {};
        (doc.records ?? []).forEach((r) => {
          map[r.studentId?._id ?? r.studentId] = { status: r.status, note: r.note ?? '' };
        });
        // pre-fill with existing, default rest to PRESENT
        list.forEach((st) => {
          if (!map[st._id]) map[st._id] = { status: 'PRESENT', note: '' };
        });
        setRecords(map);
      } else {
        setExisting(null);
        const map = {};
        list.forEach((st) => {
          map[st._id] = { status: 'PRESENT', note: '' };
        });
        setRecords(map);
      }
    } finally {
      setLoadingSt(false);
    }
  }, [canLoad, sel.classId, sel.sectionId, sel.date]);

  useEffect(() => {
    if (canLoad) loadStudents();
  }, [sel.classId, sel.sectionId, sel.date, sel.academicYearId]);

  const setStatus = (studentId, status) =>
    setRecords((r) => ({ ...r, [studentId]: { ...r[studentId], status } }));

  const setNote = (studentId, note) =>
    setRecords((r) => ({ ...r, [studentId]: { ...r[studentId], note } }));

  const markAll = (status) => {
    const map = {};
    students.forEach((st) => {
      map[st._id] = { status, note: records[st._id]?.note ?? '' };
    });
    setRecords(map);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const entries = students.map((st) => ({
        studentId: st._id,
        status: records[st._id]?.status ?? 'PRESENT',
        note: records[st._id]?.note ?? '',
      }));

      const body = {
        date: sel.date,
        academicYearId: sel.academicYearId,
        classId: sel.classId,
        sectionId: sel.sectionId,
        records: entries,
      };

      if (existing) {
        await apiClient.patch(`/attendance/${existing._id}`, { records: entries });
      } else {
        await apiClient.post('/attendance', body);
      }
      showToast('Attendance saved successfully');
      loadStudents();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const counts = Object.values(records).reduce((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      {/* Selectors */}
      <div className="card mb-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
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
        <div>
          <label className="label">Date</label>
          <input
            type="date"
            className="input w-full"
            value={sel.date}
            onChange={(e) => setField('date', e.target.value)}
          />
        </div>
      </div>

      {/* Student list */}
      {!canLoad ? (
        <div className="card py-12 text-center text-gray-400 text-sm">
          Select year, class, section and date to mark attendance.
        </div>
      ) : loadingSt ? (
        <div className="card py-12 text-center text-gray-400 text-sm">Loading students…</div>
      ) : students.length === 0 ? (
        <div className="card py-12 text-center text-gray-400 text-sm">
          No students found in this class/section.
        </div>
      ) : (
        <>
          {/* Summary + bulk actions */}
          <div className="card mb-3 flex flex-wrap items-center gap-3">
            <div className="flex gap-3 flex-1">
              {STATUSES.map((s) => (
                <span
                  key={s}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[s]}`}
                >
                  {counts[s] ?? 0} {s}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <span className="text-xs text-gray-400 mr-1">Mark all:</span>
              {STATUSES.map((s) => (
                <button
                  key={s}
                  className="text-xs px-2 py-1 rounded border border-gray-200 hover:bg-gray-50"
                  onClick={() => markAll(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Students */}
          <div className="card p-0 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">#</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Student</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Status</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Note</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {students.map((st, i) => {
                  const rec = records[st._id] ?? { status: 'PRESENT', note: '' };
                  return (
                    <tr key={st._id} className="hover:bg-gray-50">
                      <td className="px-4 py-2 text-gray-400 text-xs">{i + 1}</td>
                      <td className="px-4 py-2">
                        <p className="font-medium text-gray-900">{st.fullName}</p>
                        <p className="text-xs text-gray-400">{st.admissionNo}</p>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex gap-1 flex-wrap">
                          {STATUSES.map((s) => (
                            <button
                              key={s}
                              onClick={() => setStatus(st._id, s)}
                              className={`text-xs px-2 py-1 rounded border transition-colors ${
                                rec.status === s
                                  ? STATUS_CLR[s]
                                  : 'border-gray-200 text-gray-400 hover:bg-gray-50'
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          className="input py-1 text-xs w-40"
                          placeholder="Note (optional)"
                          value={rec.note}
                          onChange={(e) => setNote(st._id, e.target.value)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end mt-4">
            <button className="btn-primary" onClick={submit} disabled={saving}>
              {saving ? 'Saving…' : existing ? 'Update Attendance' : 'Save Attendance'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── History Tab ──────────────────────────────────────────────────────────────

function HistoryTab() {
  const [records, setRecords] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterCls, setFilterCls] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  useEffect(() => {
    apiClient.get('/classes').then((r) => setClasses(r.data.data ?? []));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterCls) p.set('classId', filterCls);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const { data } = await apiClient.get(`/attendance?${p}`);
      setRecords(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, [filterCls, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = [
    { key: 'date', label: 'Date', render: (v) => v?.slice(0, 10) ?? '—' },
    { key: 'classId', label: 'Class', render: (v) => v?.name ?? '—' },
    { key: 'sectionId', label: 'Section', render: (v) => v?.name ?? '—' },
    { key: 'records', label: 'Students', render: (v) => (Array.isArray(v) ? v.length : '—') },
    {
      key: 'records',
      label: 'Present',
      render: (v) =>
        Array.isArray(v) ? (
          <span className="text-green-700 font-medium">
            {v.filter((r) => r.status === 'PRESENT').length}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'records',
      label: 'Absent',
      render: (v) =>
        Array.isArray(v) ? (
          <span className="text-red-600 font-medium">
            {v.filter((r) => r.status === 'ABSENT').length}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'locked',
      label: 'Status',
      render: (v) =>
        v ? (
          <span className="inline-flex px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
            Locked
          </span>
        ) : (
          <span className="inline-flex px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
            Open
          </span>
        ),
    },
  ];

  return (
    <div>
      <div className="card mb-4 flex flex-wrap gap-3 items-center">
        <select
          className="input w-44"
          value={filterCls}
          onChange={(e) => setFilterCls(e.target.value)}
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-500">From</label>
          <input
            type="date"
            className="input w-40"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-500">To</label>
          <input
            type="date"
            className="input w-40"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <a
          href={`/api/attendance/export?${filterCls ? `classId=${filterCls}&` : ''}${from ? `from=${from}&` : ''}${to ? `to=${to}` : ''}`}
          className="btn-secondary text-sm ml-auto"
          target="_blank"
          rel="noreferrer"
        >
          Export CSV
        </a>
      </div>
      <div className="card p-0">
        <DataTable
          columns={columns}
          data={records}
          loading={loading}
          emptyText="No attendance records found."
        />
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'mark', label: 'Mark Attendance' },
  { id: 'history', label: 'History' },
];

export default function AttendancePage({ user }) {
  const [activeTab, setActiveTab] = useState('mark');
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Attendance</h1>
        <p className="text-sm text-gray-500 mt-0.5">Mark and track daily attendance</p>
      </div>

      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${activeTab === tab.id ? 'text-primary-600' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600 rounded-t" />
            )}
          </button>
        ))}
      </div>

      {activeTab === 'mark' && <MarkTab showToast={showToast} />}
      {activeTab === 'history' && <HistoryTab />}

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
})();
