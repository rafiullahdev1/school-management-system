/**
 * /exams
 * Exam management — create and manage exams per academic year.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

const EXAM_TYPES = ['UNIT', 'MID', 'FINAL'];
const TYPE_LABELS = { UNIT: 'Unit Test', MID: 'Mid-Term', FINAL: 'Final' };
const TYPE_COLORS = {
  UNIT: 'bg-blue-100 text-blue-700',
  MID: 'bg-yellow-100 text-yellow-700',
  FINAL: 'bg-red-100 text-red-700',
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

function ConfirmDialog({ item, onConfirm, onCancel }) {
  if (!item) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40" onClick={onCancel} />
      <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Exam</h3>
        <p className="text-sm text-gray-600 mb-6">
          Delete <strong>{item.name}</strong>? All marks sheets linked to this exam will be
          orphaned.
        </p>
        <div className="flex justify-end gap-3">
          <button className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700"
            onClick={onConfirm}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

const fmt = (d) => (d ? new Date(d).toLocaleDateString() : '—');

export default function ExamsPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [exams, setExams] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterYear, setFilterYear] = useState('');

  const [modal, setModal] = useState(null);
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const q = filterYear ? `?academicYearId=${filterYear}&limit=100` : '?limit=100';
      const [er, yr, sc] = await Promise.all([
        apiClient.get(`/exams${q}`),
        apiClient.get('/academic-years?limit=100'),
        isSuperAdmin ? apiClient.get('/schools?limit=100') : Promise.resolve(null),
      ]);
      setExams(er.data.data ?? []);
      setAcademicYears(yr.data.data ?? []);
      if (sc) setSchools(sc.data.data ?? []);
    } catch {
      showToast('Failed to load', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterYear]);

  const openAdd = () => {
    setForm({
      name: '',
      type: 'UNIT',
      academicYearId: filterYear || '',
      startDate: '',
      endDate: '',
      ...(isSuperAdmin ? { schoolId: '' } : {}),
    });
    setFormErr('');
    setModal('add');
  };

  const openEdit = (ex) => {
    setForm({
      name: ex.name,
      type: ex.type,
      academicYearId: ex.academicYearId?._id ?? ex.academicYearId ?? '',
      startDate: ex.startDate ? ex.startDate.slice(0, 10) : '',
      endDate: ex.endDate ? ex.endDate.slice(0, 10) : '',
    });
    setCurrent(ex);
    setFormErr('');
    setModal('edit');
  };

  const closeModal = () => {
    setModal(null);
    setCurrent(null);
  };

  const f = (name) => ({
    name,
    value: form[name] ?? '',
    onChange: (e) => setForm((p) => ({ ...p, [name]: e.target.value })),
  });

  const save = async () => {
    setSaving(true);
    setFormErr('');
    try {
      const body = {
        name: form.name,
        type: form.type,
        academicYearId: form.academicYearId,
        startDate: form.startDate,
        endDate: form.endDate,
        ...(isSuperAdmin && modal === 'add' ? { schoolId: form.schoolId } : {}),
      };
      if (modal === 'add') await apiClient.post('/exams', body);
      else await apiClient.patch(`/exams/${current._id}`, body);
      closeModal();
      showToast(modal === 'add' ? 'Exam created' : 'Exam updated');
      load();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await apiClient.delete(`/exams/${deleting._id}`);
      setDeleting(null);
      showToast('Exam deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  const displayed = filterYear
    ? exams.filter((e) => (e.academicYearId?._id ?? e.academicYearId) === filterYear)
    : exams;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Exams</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {displayed.length} exam{displayed.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Exam
        </button>
      </div>

      {/* Filter */}
      <div className="mb-4">
        <select
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
        >
          <option value="">All Academic Years</option>
          {academicYears.map((a) => (
            <option key={a._id} value={a._id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : displayed.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No exams yet</p>
          <p className="text-sm text-gray-400 mt-1">Create an exam so teachers can enter marks.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Name</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Type</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Academic Year</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Start</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">End</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {displayed.map((ex) => (
                <tr key={ex._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{ex.name}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[ex.type]}`}
                    >
                      {TYPE_LABELS[ex.type] ?? ex.type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{ex.academicYearId?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(ex.startDate)}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(ex.endDate)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        className="btn-secondary text-xs py-1 px-3"
                        onClick={() => openEdit(ex)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-xs py-1 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        onClick={() => setDeleting(ex)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!modal} onClose={closeModal} title={modal === 'add' ? 'Add Exam' : 'Edit Exam'}>
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}
        <div className="space-y-4">
          {isSuperAdmin && modal === 'add' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                School <span className="text-red-500">*</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.schoolId ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, schoolId: e.target.value }))}
              >
                <option value="">— Select a school —</option>
                {schools.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <InputField label="Exam Name" {...f('name')} placeholder="e.g. Mid-Term 2025" required />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Type <span className="text-red-500">*</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.type ?? 'UNIT'}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
              >
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Academic Year <span className="text-red-500">*</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.academicYearId ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, academicYearId: e.target.value }))}
              >
                <option value="">— Select —</option>
                {academicYears.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Start Date" {...f('startDate')} type="date" required />
            <InputField label="End Date" {...f('endDate')} type="date" required />
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal === 'add' ? 'Create' : 'Save'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog item={deleting} onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({ roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] })();
