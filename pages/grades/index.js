/**
 * /grades
 *
 * Marks entry and management.
 * Two tabs:
 *   "Enter Marks"  — select exam + class + section + subject, enter marks per student
 *   "View Sheets"  — browse existing marks sheets
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

// ─── Enter Marks Tab ──────────────────────────────────────────────────────────

function EnterMarksTab({ showToast }) {
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [exams, setExams] = useState([]);

  const [sel, setSel] = useState({ examId: '', classId: '', sectionId: '', subjectId: '' });
  const [entries, setEntries] = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingSt, setLoadingSt] = useState(false);
  const [existingSheet, setExistingSheet] = useState(null);

  useEffect(() => {
    Promise.all([
      apiClient.get('/classes'),
      apiClient.get('/sections'),
      apiClient.get('/exams?limit=100'),
    ]).then(([c, s, e]) => {
      setClasses(c.data.data ?? []);
      setAllSections(s.data.data ?? []);
      setExams(e.data.data ?? []);
    });
  }, []);

  const sections = allSections.filter((s) => (s.classId?._id ?? s.classId) === sel.classId);

  useEffect(() => {
    if (!sel.classId) {
      setSubjects([]);
      return;
    }
    apiClient.get(`/subjects?classId=${sel.classId}`).then((r) => setSubjects(r.data.data ?? []));
  }, [sel.classId]);

  const setField = (k, v) => {
    setSel((f) => {
      const next = { ...f, [k]: v };
      if (k === 'classId') {
        next.sectionId = '';
        next.subjectId = '';
      }
      return next;
    });
    setStudents([]);
    setEntries({});
    setExistingSheet(null);
  };

  const canLoad = sel.examId && sel.classId && sel.sectionId && sel.subjectId;

  const examOptions = exams.map((e) => ({ id: e._id, name: e.name }));

  const load = useCallback(async () => {
    if (!canLoad) return;
    setLoadingSt(true);
    try {
      const [sRes, mRes] = await Promise.all([
        apiClient.get(`/students?classId=${sel.classId}&sectionId=${sel.sectionId}`),
        apiClient.get(
          `/marks-sheets?examId=${sel.examId}&classId=${sel.classId}&sectionId=${sel.sectionId}&subjectId=${sel.subjectId}`
        ),
      ]);
      const list = sRes.data.data ?? [];
      const sheet = (mRes.data.data ?? [])[0] ?? null;

      setStudents(list);
      setExistingSheet(sheet);

      const map = {};
      if (sheet) {
        (sheet.entries ?? []).forEach((e) => {
          map[e.studentId?._id ?? e.studentId] = {
            obtainedMarks: e.isAbsent ? '' : (e.obtainedMarks ?? ''),
            isAbsent: e.isAbsent ?? false,
            note: e.note ?? '',
          };
        });
      }
      list.forEach((st) => {
        if (!map[st._id]) map[st._id] = { obtainedMarks: '', isAbsent: false, note: '' };
      });
      setEntries(map);
    } finally {
      setLoadingSt(false);
    }
  }, [canLoad, sel.examId, sel.classId, sel.sectionId, sel.subjectId]);

  useEffect(() => {
    if (canLoad) load();
  }, [sel.examId, sel.classId, sel.sectionId, sel.subjectId]);

  const setEntry = (id, k, v) => setEntries((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));

  const submit = async () => {
    setSaving(true);
    try {
      const body = {
        examId: sel.examId,
        classId: sel.classId,
        sectionId: sel.sectionId,
        subjectId: sel.subjectId,
        entries: students.map((st) => {
          const e = entries[st._id] ?? {};
          return {
            studentId: st._id,
            isAbsent: !!e.isAbsent,
            obtainedMarks: e.isAbsent
              ? undefined
              : e.obtainedMarks !== ''
                ? Number(e.obtainedMarks)
                : undefined,
            note: e.note || undefined,
          };
        }),
      };
      await apiClient.post('/marks-sheets', body);
      showToast('Marks saved successfully');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const absentCount = Object.values(entries).filter((e) => e.isAbsent).length;

  return (
    <div>
      <div className="card mb-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="label">
            Exam <span className="text-red-500">*</span>
          </label>
          {examOptions.length > 0 ? (
            <select
              className="input w-full"
              value={sel.examId}
              onChange={(e) => setField('examId', e.target.value)}
            >
              <option value="">Select exam</option>
              {examOptions.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input w-full"
              placeholder="Paste Exam ID"
              value={sel.examId}
              onChange={(e) => setField('examId', e.target.value)}
            />
          )}
        </div>
        <div>
          <label className="label">
            Class <span className="text-red-500">*</span>
          </label>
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
          <label className="label">
            Section <span className="text-red-500">*</span>
          </label>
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
          <label className="label">
            Subject <span className="text-red-500">*</span>
          </label>
          <select
            className="input w-full"
            value={sel.subjectId}
            onChange={(e) => setField('subjectId', e.target.value)}
            disabled={!sel.classId}
          >
            <option value="">{sel.classId ? 'Select subject' : 'Choose class first'}</option>
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!canLoad ? (
        <div className="card py-12 text-center text-gray-400 text-sm">
          Select exam, class, section and subject to enter marks.
        </div>
      ) : loadingSt ? (
        <div className="card py-12 text-center text-gray-400 text-sm">Loading…</div>
      ) : students.length === 0 ? (
        <div className="card py-12 text-center text-gray-400 text-sm">
          No students found in this class/section.
        </div>
      ) : (
        <>
          {existingSheet && (
            <div className="mb-3 text-sm text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
              Existing marks sheet found — saving will overwrite all entries.
            </div>
          )}
          <div className="card mb-3 text-sm text-gray-500 flex gap-4">
            <span>{students.length} students</span>
            <span>·</span>
            <span className="text-red-600">{absentCount} marked absent</span>
          </div>
          <div className="card p-0 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500 w-8">#</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Student</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500 w-32">Marks</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500 w-24">Absent</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Note</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {students.map((st, i) => {
                  const e = entries[st._id] ?? {};
                  return (
                    <tr
                      key={st._id}
                      className={`hover:bg-gray-50 ${e.isAbsent ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-2 text-gray-400 text-xs">{i + 1}</td>
                      <td className="px-4 py-2">
                        <p className="font-medium text-gray-900">{st.fullName}</p>
                        <p className="text-xs text-gray-400">{st.admissionNo}</p>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          min="0"
                          className="input py-1 w-24"
                          placeholder="—"
                          value={e.obtainedMarks ?? ''}
                          disabled={e.isAbsent}
                          onChange={(ev) => setEntry(st._id, 'obtainedMarks', ev.target.value)}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded"
                            checked={!!e.isAbsent}
                            onChange={(ev) => setEntry(st._id, 'isAbsent', ev.target.checked)}
                          />
                          <span className="text-xs text-gray-500">Absent</span>
                        </label>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          className="input py-1 text-xs w-36"
                          placeholder="Note…"
                          value={e.note ?? ''}
                          onChange={(ev) => setEntry(st._id, 'note', ev.target.value)}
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
              {saving ? 'Saving…' : 'Save Marks'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── View Sheets Tab ──────────────────────────────────────────────────────────

function ViewSheetsTab() {
  const [sheets, setSheets] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterCls, setFilterCls] = useState('');

  useEffect(() => {
    apiClient.get('/classes').then((r) => setClasses(r.data.data ?? []));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterCls) p.set('classId', filterCls);
      const { data } = await apiClient.get(`/marks-sheets?${p}`);
      setSheets(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, [filterCls]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = [
    { key: 'examId', label: 'Exam', render: (v) => v?.name ?? '—' },
    { key: 'classId', label: 'Class', render: (v) => v?.name ?? '—' },
    { key: 'sectionId', label: 'Section', render: (v) => v?.name ?? '—' },
    { key: 'subjectId', label: 'Subject', render: (v) => v?.name ?? '—' },
    { key: 'entries', label: 'Students', render: (v) => (Array.isArray(v) ? v.length : '—') },
    {
      key: 'entries',
      label: 'Absent',
      render: (v) =>
        Array.isArray(v) ? (
          <span className="text-red-600 font-medium">{v.filter((e) => e.isAbsent).length}</span>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <div>
      <div className="card mb-4 flex gap-3">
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
        <a
          href="/api/marks-sheets/export"
          target="_blank"
          rel="noreferrer"
          className="btn-secondary text-sm ml-auto"
        >
          Export CSV
        </a>
      </div>
      <div className="card p-0">
        <DataTable
          columns={columns}
          data={sheets}
          loading={loading}
          emptyText="No marks sheets found."
        />
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'enter', label: 'Enter Marks' },
  { id: 'view', label: 'View Sheets' },
];

export default function GradesPage() {
  const [activeTab, setActiveTab] = useState('enter');
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Grades &amp; Marks</h1>
        <p className="text-sm text-gray-500 mt-0.5">Enter and view exam marks</p>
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

      {activeTab === 'enter' && <EnterMarksTab showToast={showToast} />}
      {activeTab === 'view' && <ViewSheetsTab />}
      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
})();
