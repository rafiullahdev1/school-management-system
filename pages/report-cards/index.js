/**
 * /report-cards
 *
 * Report card viewer.
 * Select class + section, browse students, download PDF per student.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | TEACHER
 */

import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ReportCardsPage() {
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [students, setStudents] = useState([]);
  const [sheets, setSheets] = useState([]); // to get exam options
  const [loading, setLoading] = useState(false);

  const [sel, setSel] = useState({ classId: '', sectionId: '', examId: '' });
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([
      apiClient.get('/classes'),
      apiClient.get('/sections'),
      apiClient.get('/marks-sheets'),
    ]).then(([c, s, m]) => {
      setClasses(c.data.data ?? []);
      setAllSections(s.data.data ?? []);
      setSheets(m.data.data ?? []);
    });
  }, []);

  const sections = allSections.filter((s) => (s.classId?._id ?? s.classId) === sel.classId);

  // Unique exams from marks sheets
  const examOptions = [
    ...new Map(
      sheets
        .filter((s) => s.examId)
        .map((s) => [
          s.examId?._id ?? s.examId,
          s.examId?.name ?? String(s.examId?._id ?? s.examId),
        ])
    ),
  ].map(([id, name]) => ({ id, name }));

  const setField = (k, v) => {
    setSel((f) => {
      const next = { ...f, [k]: v };
      if (k === 'classId') next.sectionId = '';
      return next;
    });
    if (k !== 'examId') setStudents([]);
  };

  const canLoad = sel.classId && sel.sectionId;

  useEffect(() => {
    if (!canLoad) {
      setStudents([]);
      return;
    }
    setLoading(true);
    apiClient
      .get(`/students?classId=${sel.classId}&sectionId=${sel.sectionId}`)
      .then((r) => setStudents(r.data.data ?? []))
      .finally(() => setLoading(false));
  }, [sel.classId, sel.sectionId]);

  const filtered = students.filter((st) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return st.fullName?.toLowerCase().includes(q) || st.admissionNo?.toLowerCase().includes(q);
  });

  const pdfUrl = (studentId) => {
    const base = `/api/report-cards/${studentId}/pdf`;
    return sel.examId ? `${base}?examId=${sel.examId}` : base;
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Report Cards</h1>
        <p className="text-sm text-gray-500 mt-0.5">Download student report cards as PDF</p>
      </div>

      {/* Selectors */}
      <div className="card mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            Exam <span className="text-gray-400 font-normal">(optional)</span>
          </label>
          {examOptions.length > 0 ? (
            <select
              className="input w-full"
              value={sel.examId}
              onChange={(e) => setField('examId', e.target.value)}
            >
              <option value="">All / Latest</option>
              {examOptions.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input w-full"
              placeholder="Exam ID (optional)"
              value={sel.examId}
              onChange={(e) => setField('examId', e.target.value)}
            />
          )}
        </div>
      </div>

      {/* Student list */}
      {!canLoad ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          Select class and section to view students.
        </div>
      ) : loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading students…</div>
      ) : students.length === 0 ? (
        <div className="card py-16 text-center text-gray-400 text-sm">
          No students found in this class/section.
        </div>
      ) : (
        <>
          <div className="card mb-3">
            <input
              className="input w-full"
              placeholder="Search student name or admission no…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Download all */}
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-gray-500">
              {filtered.length} student{filtered.length !== 1 ? 's' : ''}
            </p>
          </div>

          <div className="card p-0 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">#</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Student</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Admission No</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Gender</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-500">Report Card</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {filtered.map((st, i) => (
                  <tr key={st._id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-400 text-xs">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{st.fullName}</td>
                    <td className="px-4 py-3 text-gray-600 font-mono text-xs">{st.admissionNo}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{st.gender}</td>
                    <td className="px-4 py-3">
                      <a
                        href={pdfUrl(st._id)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-800 border border-primary-200 hover:bg-primary-50 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        <PdfIcon className="h-3.5 w-3.5" />
                        Download PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function PdfIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
      />
    </svg>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
})();
