/**
 * /academic-years
 *
 * Academic year management — SUPER_ADMIN | SCHOOL_ADMIN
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
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Confirm Delete</h3>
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

export default function AcademicYearsPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [years, setYears] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modal, setModal] = useState(null); // 'add' | 'edit'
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

  // ── Load ──────────────────────────────────────────────────────────────────

  const load = async () => {
    setLoading(true);
    try {
      const [yr, sc] = await Promise.all([
        apiClient.get('/academic-years?limit=100'),
        isSuperAdmin ? apiClient.get('/schools?limit=100') : Promise.resolve(null),
      ]);
      setYears(yr.data.data ?? []);
      if (sc) setSchools(sc.data.data ?? []);
    } catch {
      showToast('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // ── Modal helpers ────────────────────────────────────────────────────────

  const openAdd = () => {
    setForm({
      name: '',
      startDate: '',
      endDate: '',
      isActive: false,
      ...(isSuperAdmin ? { schoolId: '' } : {}),
    });
    setFormErr('');
    setModal('add');
  };

  const openEdit = (yr) => {
    setForm({
      name: yr.name,
      startDate: yr.startDate ? yr.startDate.slice(0, 10) : '',
      endDate: yr.endDate ? yr.endDate.slice(0, 10) : '',
      isActive: yr.isActive ?? false,
    });
    setCurrent(yr);
    setFormErr('');
    setModal('edit');
  };

  const closeModal = () => {
    setModal(null);
    setCurrent(null);
  };

  const save = async () => {
    setSaving(true);
    setFormErr('');
    try {
      const body = {
        name: form.name,
        startDate: form.startDate,
        endDate: form.endDate,
        isActive: form.isActive,
        ...(isSuperAdmin && modal === 'add' ? { schoolId: form.schoolId } : {}),
      };

      if (modal === 'add') {
        await apiClient.post('/academic-years', body);
      } else {
        await apiClient.patch(`/academic-years/${current._id}`, body);
      }
      closeModal();
      showToast(modal === 'add' ? 'Academic year created' : 'Academic year updated');
      load();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await apiClient.delete(`/academic-years/${deleting._id}`);
      setDeleting(null);
      showToast('Deleted successfully');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────

  const fmt = (d) => (d ? new Date(d).toLocaleDateString() : '—');

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Academic Years</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {years.length} year{years.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Academic Year
        </button>
      </div>

      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : years.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No academic years yet</p>
          <p className="text-sm text-gray-400 mt-1">Click "Add Academic Year" to create one.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Name</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Start Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">End Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {years.map((yr) => (
                <tr key={yr._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{yr.name}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(yr.startDate)}</td>
                  <td className="px-4 py-3 text-gray-600">{fmt(yr.endDate)}</td>
                  <td className="px-4 py-3">
                    {yr.isActive ? (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
                        Inactive
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        className="btn-secondary text-xs py-1 px-3"
                        onClick={() => openEdit(yr)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-xs py-1 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        onClick={() => setDeleting(yr)}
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

      {/* Modal */}
      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Academic Year' : 'Edit Academic Year'}
      >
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
                onChange={(e) => setForm((f) => ({ ...f, schoolId: e.target.value }))}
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
          <InputField
            label="Name"
            name="name"
            value={form.name ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. 2025 / 2026"
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <InputField
              label="Start Date"
              name="startDate"
              type="date"
              value={form.startDate ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              required
            />
            <InputField
              label="End Date"
              name="endDate"
              type="date"
              value={form.endDate ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
              required
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive ?? false}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="rounded border-gray-300"
            />
            Mark as active year
          </label>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal === 'add' ? 'Create' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog item={deleting} onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({ roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] })();
