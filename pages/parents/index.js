/**
 * /parents
 *
 * Parent / guardian management — list, add, edit, delete.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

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

const EMPTY_FORM = { fullName: '', phone: '', email: '', address: '' };

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ParentsPage() {
  const [parents, setParents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modal, setModal] = useState(null);
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/parents');
      setParents(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = parents.filter((p) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      p.fullName?.toLowerCase().includes(q) ||
      p.phone?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q)
    );
  });

  const field = (name) => ({
    name,
    value: form[name] ?? '',
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  const openAdd = () => {
    setModal('add');
    setCurrent(null);
    setForm(EMPTY_FORM);
    setFormErr('');
  };

  const openEdit = (p) => {
    setModal('edit');
    setCurrent(p);
    setForm({
      fullName: p.fullName ?? '',
      phone: p.phone ?? '',
      email: p.email ?? '',
      address: p.address ?? '',
    });
    setFormErr('');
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
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
      };
      if (modal === 'add') {
        await apiClient.post('/parents', body);
      } else {
        await apiClient.patch(`/parents/${current._id}`, body);
      }
      closeModal();
      showToast(modal === 'add' ? 'Parent added' : 'Parent updated');
      load();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await apiClient.delete(`/parents/${deleting._id}`);
      setDeleting(null);
      showToast('Parent deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  const columns = [
    { key: 'fullName', label: 'Name' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email', render: (v) => v || <span className="text-gray-300">—</span> },
    {
      key: 'linkedStudents',
      label: 'Students',
      render: (v) => (
        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
          {Array.isArray(v) ? v.length : 0} linked
        </span>
      ),
    },
    {
      key: '_id',
      label: '',
      render: (_, row) => (
        <div className="flex gap-3">
          <button
            className="text-xs text-blue-600 hover:text-blue-800 font-medium"
            onClick={() => openEdit(row)}
          >
            Edit
          </button>
          <button
            className="text-xs text-red-500 hover:text-red-700 font-medium"
            onClick={() => setDeleting(row)}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Parents</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} of {parents.length} parent{parents.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Parent
        </button>
      </div>

      <div className="card mb-4">
        <input
          className="input w-full"
          placeholder="Search name, phone or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card p-0">
        <DataTable
          columns={columns}
          data={filtered}
          loading={loading}
          emptyText="No parents found."
        />
      </div>

      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Parent' : 'Edit Parent'}
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}
        <div className="space-y-4">
          <InputField
            label="Full Name"
            {...field('fullName')}
            placeholder="Parent's full name"
            required
          />
          <InputField label="Phone" {...field('phone')} placeholder="+1234567890" required />
          <InputField
            label="Email"
            {...field('email')}
            type="email"
            placeholder="email@example.com"
          />
          <InputField label="Address" {...field('address')} placeholder="Home address (optional)" />
        </div>
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal === 'add' ? 'Add Parent' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Parent</h3>
            <p className="text-sm text-gray-600 mb-6">
              Delete <strong>{deleting.fullName}</strong>? This will soft-delete the record.
            </p>
            <div className="flex justify-end gap-3">
              <button className="btn-secondary" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button
                className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700"
                onClick={doDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION'],
})();
