/**
 * /settings
 *
 * School settings — Academic Years and Subjects management.
 * Tabs: Academic Years | Subjects
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

// ─── Shared helpers ───────────────────────────────────────────────────────────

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
          Delete <strong>{item.name}</strong>? This action cannot be undone.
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

// ─── Academic Years tab ───────────────────────────────────────────────────────

const EMPTY_AY = { name: '', startDate: '', endDate: '', isActive: false };

function AcademicYearsTab({ showToast }) {
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_AY);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/academic-years');
      setYears(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const field = (name) => ({
    name,
    value: form[name] ?? '',
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  const openAdd = () => {
    setModal('add');
    setCurrent(null);
    setForm(EMPTY_AY);
    setFormErr('');
  };

  const openEdit = (y) => {
    setModal('edit');
    setCurrent(y);
    setForm({
      name: y.name,
      startDate: y.startDate ? y.startDate.slice(0, 10) : '',
      endDate: y.endDate ? y.endDate.slice(0, 10) : '',
      isActive: y.isActive ?? false,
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
        name: form.name.trim(),
        startDate: form.startDate,
        endDate: form.endDate,
        isActive: form.isActive,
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

  const toggleActive = async (year) => {
    try {
      await apiClient.patch(`/academic-years/${year._id}`, { isActive: !year.isActive });
      showToast(year.isActive ? 'Year deactivated' : 'Year set as active');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Update failed', 'error');
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await apiClient.delete(`/academic-years/${deleting._id}`);
      setDeleting(null);
      showToast('Academic year deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">
          {years.length} academic year{years.length !== 1 ? 's' : ''}
        </p>
        <button className="btn-primary" onClick={openAdd}>
          + Add Year
        </button>
      </div>

      {loading ? (
        <div className="card py-12 text-center text-gray-400 text-sm">Loading…</div>
      ) : years.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-gray-500 font-medium">No academic years</p>
          <p className="text-sm text-gray-400 mt-1">Add a year to get started with enrollment.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-50">
              <tr>
                {['Name', 'Start Date', 'End Date', 'Status', ''].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {years.map((y) => (
                <tr key={y._id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-900 text-sm">{y.name}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {y.startDate ? new Date(y.startDate).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {y.endDate ? new Date(y.endDate).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleActive(y)}
                      className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                        y.isActive
                          ? 'bg-green-100 text-green-700 hover:bg-green-200'
                          : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                      }`}
                    >
                      {y.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 justify-end">
                      <button
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                        onClick={() => openEdit(y)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-xs text-red-500 hover:text-red-700 font-medium"
                        onClick={() => setDeleting(y)}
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
          <InputField label="Year Name" {...field('name')} placeholder="e.g. 2024–2025" required />
          <div className="grid grid-cols-2 gap-4">
            <InputField label="Start Date" {...field('startDate')} type="date" required />
            <InputField label="End Date" {...field('endDate')} type="date" required />
          </div>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              className={`relative w-10 h-5 rounded-full transition-colors ${form.isActive ? 'bg-primary-500' : 'bg-gray-300'}`}
              onClick={() => setForm((f) => ({ ...f, isActive: !f.isActive }))}
            >
              <div
                className={`absolute top-0.5 left-0.5 h-4 w-4 bg-white rounded-full shadow transition-transform ${form.isActive ? 'translate-x-5' : ''}`}
              />
            </div>
            <span className="text-sm text-gray-700">Set as active year</span>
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

      <ConfirmDialog item={deleting} onConfirm={doDelete} onCancel={() => setDeleting(null)} />
    </div>
  );
}

// ─── Subjects tab ─────────────────────────────────────────────────────────────

const EMPTY_SUBJECT = { classId: '', name: '', code: '', isOptional: false };

function SubjectsTab({ showToast }) {
  const [subjects, setSubjects] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterCls, setFilterCls] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_SUBJECT);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    apiClient.get('/classes').then((r) => setClasses(r.data.data ?? []));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/subjects');
      setSubjects(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const classMap = classes.reduce((m, c) => {
    m[c._id] = c.name;
    return m;
  }, {});

  const filtered = subjects.filter((s) => {
    if (filterCls && (s.classId?._id ?? s.classId) !== filterCls) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!s.name?.toLowerCase().includes(q) && !s.code?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const field = (name) => ({
    name,
    value: form[name] ?? '',
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  const openAdd = () => {
    setModal('add');
    setCurrent(null);
    setForm(EMPTY_SUBJECT);
    setFormErr('');
  };

  const openEdit = (s) => {
    setModal('edit');
    setCurrent(s);
    setForm({
      classId: s.classId?._id ?? s.classId ?? '',
      name: s.name ?? '',
      code: s.code ?? '',
      isOptional: s.isOptional ?? false,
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
      const body = { ...form, name: form.name.trim(), code: form.code.trim() };
      if (modal === 'add') {
        await apiClient.post('/subjects', body);
      } else {
        await apiClient.patch(`/subjects/${current._id}`, body);
      }
      closeModal();
      showToast(modal === 'add' ? 'Subject created' : 'Subject updated');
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
      await apiClient.delete(`/subjects/${deleting._id}`);
      setDeleting(null);
      showToast('Subject deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          className="input flex-1 min-w-[180px]"
          placeholder="Search subject name or code…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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
        {(search || filterCls) && (
          <button
            className="text-sm text-gray-400 hover:text-gray-600"
            onClick={() => {
              setSearch('');
              setFilterCls('');
            }}
          >
            Clear
          </button>
        )}
        <button className="btn-primary ml-auto" onClick={openAdd}>
          + Add Subject
        </button>
      </div>

      {loading ? (
        <div className="card py-12 text-center text-gray-400 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-gray-500 font-medium">No subjects found</p>
          <p className="text-sm text-gray-400 mt-1">Add a subject or adjust your filters.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-50">
              <tr>
                {['Code', 'Name', 'Class', 'Optional', ''].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {filtered.map((s) => {
                const clsId = s.classId?._id ?? s.classId ?? '';
                const clsName = classMap[clsId] ?? s.classId?.name ?? '—';
                return (
                  <tr key={s._id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 bg-gray-100 text-gray-700 rounded text-xs font-mono font-medium">
                        {s.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{s.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{clsName}</td>
                    <td className="px-4 py-3">
                      {s.isOptional ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">
                          Optional
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                          Core
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 justify-end">
                        <button
                          className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                          onClick={() => openEdit(s)}
                        >
                          Edit
                        </button>
                        <button
                          className="text-xs text-red-500 hover:text-red-700 font-medium"
                          onClick={() => setDeleting(s)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Subject' : 'Edit Subject'}
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}
        <div className="space-y-4">
          {modal === 'add' && (
            <div>
              <label className="label">
                Class <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.classId}
                onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
              >
                <option value="">Select a class</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <InputField
              label="Subject Name"
              {...field('name')}
              placeholder="e.g. Mathematics"
              required
            />
            <InputField label="Code" {...field('code')} placeholder="e.g. MATH" required />
          </div>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-primary-600"
              checked={!!form.isOptional}
              onChange={(e) => setForm((f) => ({ ...f, isOptional: e.target.checked }))}
            />
            <span className="text-sm text-gray-700">Optional subject (elective)</span>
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

      <ConfirmDialog item={deleting} onConfirm={doDelete} onCancel={() => setDeleting(null)} />
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'years', label: 'Academic Years' },
  { id: 'subjects', label: 'Subjects' },
];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('years');
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Manage academic years and subject catalogue</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === tab.id ? 'text-primary-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-600 rounded-t" />
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'years' && <AcademicYearsTab showToast={showToast} />}
      {activeTab === 'subjects' && <SubjectsTab showToast={showToast} />}

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
})();
