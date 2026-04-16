/**
 * /terms
 * Term management — create and manage school terms within academic years.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */
import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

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
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Term</h3>
        <p className="text-sm text-gray-600 mb-6">
          Delete <strong>{item.name}</strong>? This cannot be undone.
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

export default function TermsPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [terms, setTerms] = useState([]);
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
      const [tr, yr, sc] = await Promise.all([
        apiClient.get(`/terms${q}`),
        apiClient.get('/academic-years?limit=100'),
        isSuperAdmin ? apiClient.get('/schools?limit=100') : Promise.resolve(null),
      ]);
      setTerms(tr.data.data ?? []);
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
      academicYearId: filterYear || '',
      startDate: '',
      endDate: '',
      ...(isSuperAdmin ? { schoolId: '' } : {}),
    });
    setFormErr('');
    setModal('add');
  };

  const openEdit = (t) => {
    setForm({
      name: t.name,
      academicYearId: t.academicYearId?._id ?? t.academicYearId ?? '',
      startDate: t.startDate ? t.startDate.slice(0, 10) : '',
      endDate: t.endDate ? t.endDate.slice(0, 10) : '',
    });
    setCurrent(t);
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
        academicYearId: form.academicYearId,
        startDate: form.startDate,
        endDate: form.endDate,
        ...(isSuperAdmin && modal === 'add' ? { schoolId: form.schoolId } : {}),
      };
      if (modal === 'add') await apiClient.post('/terms', body);
      else await apiClient.patch(`/terms/${current._id}`, body);
      closeModal();
      showToast(modal === 'add' ? 'Term created' : 'Term updated');
      load();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await apiClient.delete(`/terms/${deleting._id}`);
      setDeleting(null);
      showToast('Term deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  const displayed = filterYear
    ? terms.filter((t) => (t.academicYearId?._id ?? t.academicYearId) === filterYear)
    : terms;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Terms</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {displayed.length} term{displayed.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Term
        </button>
      </div>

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

      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : displayed.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No terms yet</p>
          <p className="text-sm text-gray-400 mt-1">
            Terms divide the academic year into manageable periods (e.g. Term 1, Term 2).
          </p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Term</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Academic Year</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Start</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">End</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {displayed.map((t) => (
                <tr key={t._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{t.name}</td>
                  <td className="px-4 py-3 text-gray-600">{t.academicYearId?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(t.startDate)}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(t.endDate)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        className="btn-secondary text-xs py-1 px-3"
                        onClick={() => openEdit(t)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-xs py-1 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        onClick={() => setDeleting(t)}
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

      <Modal open={!!modal} onClose={closeModal} title={modal === 'add' ? 'Add Term' : 'Edit Term'}>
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
          <InputField
            label="Term Name"
            {...f('name')}
            placeholder="e.g. Term 1, First Semester"
            required
          />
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
