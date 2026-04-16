/**
 * /teachers
 *
 * Teacher management — list, add, edit, toggle active, delete.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

// ─── Small shared components ──────────────────────────────────────────────────

function Badge({ text, className }) {
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>
      {text}
    </span>
  );
}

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

// ─── Constants ────────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  employeeId: '',
  fullName: '',
  email: '',
  phone: '',
  designation: '',
  isActive: true,
};

// ─── Page ────────────────────────────────────────────────────────────────────

export default function TeachersPage() {
  // ── Data ─────────────────────────────────────────────────────────────────────
  const [teachers, setTeachers] = useState([]);
  const [sections, setSections] = useState([]); // for "class teacher of" dropdown
  const [classes, setClasses] = useState([]); // for class labels in the dropdown
  const [loading, setLoading] = useState(true);

  // ── Filters ──────────────────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState('');

  // ── Modal ─────────────────────────────────────────────────────────────────────
  const [modal, setModal] = useState(null); // 'add' | 'edit'
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // ── Delete / Toast ────────────────────────────────────────────────────────────
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Load lookup tables ────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([apiClient.get('/sections'), apiClient.get('/classes')]).then(([s, c]) => {
      setSections(s.data.data ?? []);
      setClasses(c.data.data ?? []);
    });
  }, []);

  // Build a classId → name map for the section labels
  const classMap = classes.reduce((m, c) => {
    m[c._id] = c.name;
    return m;
  }, {});

  // ── Load teachers ─────────────────────────────────────────────────────────────
  const loadTeachers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/teachers');
      setTeachers(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeachers();
  }, [loadTeachers]);

  // ── Client-side filtering ─────────────────────────────────────────────────────
  const filtered = teachers.filter((t) => {
    if (filterActive === 'true' && !t.isActive) return false;
    if (filterActive === 'false' && t.isActive) return false;
    if (search) {
      const q = search.toLowerCase();
      if (
        !t.fullName?.toLowerCase().includes(q) &&
        !t.email?.toLowerCase().includes(q) &&
        !t.employeeId?.toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });

  // ── Modal helpers ─────────────────────────────────────────────────────────────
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

  const openEdit = (t) => {
    setModal('edit');
    setCurrent(t);
    setForm({
      employeeId: t.employeeId ?? '',
      fullName: t.fullName ?? '',
      email: t.email ?? '',
      phone: t.phone ?? '',
      designation: t.designation ?? '',
      isActive: t.isActive ?? true,
      classTeacherOf: t.classTeacherOf?._id ?? t.classTeacherOf ?? '',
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
        employeeId: form.employeeId.trim(),
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        isActive: form.isActive,
        ...(form.designation?.trim() ? { designation: form.designation.trim() } : {}),
        ...(form.classTeacherOf
          ? { classTeacherOf: form.classTeacherOf }
          : { classTeacherOf: null }),
      };

      if (modal === 'add') {
        await apiClient.post('/teachers', body);
      } else {
        await apiClient.patch(`/teachers/${current._id}`, body);
      }
      closeModal();
      showToast(modal === 'add' ? 'Teacher added successfully' : 'Teacher updated');
      loadTeachers();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  // Quick toggle active/inactive
  const toggleActive = async (teacher) => {
    try {
      await apiClient.patch(`/teachers/${teacher._id}`, { isActive: !teacher.isActive });
      showToast(teacher.isActive ? 'Teacher deactivated' : 'Teacher activated');
      loadTeachers();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Update failed', 'error');
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await apiClient.delete(`/teachers/${deleting._id}`);
      setDeleting(null);
      showToast('Teacher deleted');
      loadTeachers();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  // ── Table columns ─────────────────────────────────────────────────────────────
  const columns = [
    { key: 'employeeId', label: 'Employee ID' },
    { key: 'fullName', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    {
      key: 'designation',
      label: 'Designation',
      render: (v) => v || <span className="text-gray-300">—</span>,
    },
    {
      key: 'isActive',
      label: 'Status',
      render: (v, row) => (
        <button
          title="Click to toggle"
          onClick={() => toggleActive(row)}
          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
            v
              ? 'bg-green-100 text-green-700 hover:bg-green-200'
              : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
          }`}
        >
          {v ? 'Active' : 'Inactive'}
        </button>
      ),
    },
    {
      key: '_id',
      label: '',
      render: (_, row) => (
        <div className="flex items-center gap-3">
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

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Teachers</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} of {teachers.length} teacher{teachers.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Teacher
        </button>
      </div>

      {/* Filters */}
      <div className="card mb-4 flex flex-wrap gap-3 items-center">
        <input
          className="input flex-1 min-w-[200px]"
          placeholder="Search name, email or employee ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-40"
          value={filterActive}
          onChange={(e) => setFilterActive(e.target.value)}
        >
          <option value="">All Status</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
        {(search || filterActive) && (
          <button
            className="text-sm text-gray-400 hover:text-gray-600"
            onClick={() => {
              setSearch('');
              setFilterActive('');
            }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="card p-0">
        <DataTable
          columns={columns}
          data={filtered}
          loading={loading}
          emptyText="No teachers match your filters."
        />
      </div>

      {/* ── Add / Edit Modal ─────────────────────────────────────────────────── */}
      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Teacher' : 'Edit Teacher'}
        size="lg"
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              label="Employee ID"
              {...field('employeeId')}
              placeholder="e.g. TCH-001"
              required
            />
            <InputField
              label="Full Name"
              {...field('fullName')}
              placeholder="Teacher's full name"
              required
            />
            <InputField
              label="Email"
              {...field('email')}
              type="email"
              placeholder="teacher@school.edu"
              required
            />
            <InputField
              label="Phone"
              {...field('phone')}
              type="tel"
              placeholder="+1234567890"
              required
            />
            <InputField
              label="Designation"
              {...field('designation')}
              placeholder="e.g. Senior Teacher, HOD"
            />
            <div>
              <label className="label">Class Teacher Of</label>
              <select
                className="input w-full"
                value={form.classTeacherOf ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, classTeacherOf: e.target.value }))}
              >
                <option value="">None (not a class teacher)</option>
                {sections.map((s) => {
                  const clsName = classMap[s.classId?._id ?? s.classId] ?? '';
                  return (
                    <option key={s._id} value={s._id}>
                      {clsName ? `${clsName} – ${s.name}` : s.name}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Active toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              className={`relative w-10 h-5 rounded-full transition-colors ${form.isActive ? 'bg-primary-500' : 'bg-gray-300'}`}
              onClick={() => setForm((f) => ({ ...f, isActive: !f.isActive }))}
            >
              <div
                className={`absolute top-0.5 left-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform ${form.isActive ? 'translate-x-5' : ''}`}
              />
            </div>
            <span className="text-sm text-gray-700">
              {form.isActive
                ? 'Active — teacher can log in and be assigned classes'
                : 'Inactive — teacher is deactivated'}
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal === 'add' ? 'Add Teacher' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      {/* ── Delete confirm ─────────────────────────────────────────────────── */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Teacher</h3>
            <p className="text-sm text-gray-600 mb-6">
              Delete <strong>{deleting.fullName}</strong>? The record will be soft-deleted and can
              be restored later.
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
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
})();
