/**
 * /classes
 *
 * Classes & Sections management.
 * Each class row expands to reveal its sections.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN
 */

import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg text-sm font-medium transition-all ${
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

function ChevronIcon({ open }) {
  return (
    <svg
      className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2.5}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
    </svg>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ClassesPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  // Modal
  const [modal, setModal] = useState(null); // 'addClass'|'editClass'|'addSection'|'editSection'
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Delete confirm
  const [deleting, setDeleting] = useState(null); // { url, name }

  // Toast
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Data loading ────────────────────────────────────────────────────────────

  const load = async () => {
    setLoading(true);
    try {
      const requests = [apiClient.get('/classes'), apiClient.get('/sections')];
      if (isSuperAdmin) requests.push(apiClient.get('/schools?limit=100'));
      const [cr, sr, scr] = await Promise.all(requests);
      setClasses(cr.data.data ?? []);
      setSections(sr.data.data ?? []);
      if (scr) setSchools(scr.data.data ?? []);
    } catch {
      showToast('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Group sections by classId string
  const sectionsByClass = sections.reduce((acc, s) => {
    const key = s.classId?._id ?? s.classId ?? '';
    (acc[key] = acc[key] ?? []).push(s);
    return acc;
  }, {});

  // ── Modal helpers ───────────────────────────────────────────────────────────

  const openModal = (type, item = null) => {
    setModal(type);
    setCurrent(item);
    setFormErr('');
    if (type === 'addClass')
      setForm({ name: '', sortOrder: 0, ...(isSuperAdmin ? { schoolId: '' } : {}) });
    if (type === 'editClass') setForm({ name: item.name, sortOrder: item.sortOrder ?? 0 });
    if (type === 'addSection')
      setForm({
        classId: item?._id ?? '',
        name: '',
        capacity: 40,
        ...(isSuperAdmin ? { schoolId: item?.schoolId ?? '' } : {}),
      });
    if (type === 'editSection') setForm({ name: item.name, capacity: item.capacity ?? 40 });
  };

  const closeModal = () => {
    setModal(null);
    setCurrent(null);
  };

  const handleField = (e) =>
    setForm((f) => ({
      ...f,
      [e.target.name]: e.target.type === 'number' ? Number(e.target.value) : e.target.value,
    }));

  const save = async () => {
    setSaving(true);
    setFormErr('');
    try {
      const routes = {
        addClass: { url: '/api/classes', method: 'POST' },
        editClass: { url: `/api/classes/${current?._id}`, method: 'PATCH' },
        addSection: { url: '/api/sections', method: 'POST' },
        editSection: { url: `/api/sections/${current?._id}`, method: 'PATCH' },
      };
      const { url, method } = routes[modal];
      const apiPath = url.replace('/api', '');
      if (method === 'POST') await apiClient.post(apiPath, form);
      else await apiClient.patch(apiPath, form);
      closeModal();
      showToast(modal.startsWith('add') ? 'Created successfully' : 'Updated successfully');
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
      await apiClient.delete(deleting.url.replace('/api', ''));
      setDeleting(null);
      showToast('Deleted successfully');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Classes &amp; Sections</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {classes.length} class{classes.length !== 1 ? 'es' : ''} · {sections.length} section
            {sections.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={() => openModal('addClass')}>
          + Add Class
        </button>
      </div>

      {/* List */}
      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : classes.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No classes yet</p>
          <p className="text-sm text-gray-400 mt-1">
            Click "Add Class" to create your first class.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {classes
            .slice()
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))
            .map((cls) => {
              const clsSections = sectionsByClass[cls._id] ?? [];
              const isOpen = !!expanded[cls._id];

              return (
                <div key={cls._id} className="card p-0 overflow-hidden border border-gray-200">
                  {/* Class row */}
                  <div className="flex items-center gap-3 px-4 py-3">
                    <button
                      className="text-gray-400 hover:text-gray-600 shrink-0"
                      onClick={() => setExpanded((e) => ({ ...e, [cls._id]: !e[cls._id] }))}
                      title={isOpen ? 'Collapse' : 'Expand'}
                    >
                      <ChevronIcon open={isOpen} />
                    </button>

                    <div className="flex-1 min-w-0">
                      <span className="font-semibold text-gray-900">{cls.name}</span>
                      <span className="ml-3 inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">
                        {clsSections.length} section{clsSections.length !== 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        className="btn-secondary text-xs py-1.5 px-3"
                        onClick={() => openModal('addSection', cls)}
                      >
                        + Section
                      </button>
                      <button
                        className="btn-secondary text-xs py-1.5 px-3"
                        onClick={() => openModal('editClass', cls)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-xs py-1.5 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                        onClick={() =>
                          setDeleting({ url: `/api/classes/${cls._id}`, name: cls.name })
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {/* Sections panel */}
                  {isOpen && (
                    <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                      {clsSections.length === 0 ? (
                        <p className="text-sm text-gray-400">
                          No sections yet — click "+ Section" above to add one.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {clsSections
                            .slice()
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map((sec) => (
                              <div
                                key={sec._id}
                                className="flex items-center gap-2 bg-white rounded-lg border border-gray-200 px-3 py-2 text-sm"
                              >
                                <span className="font-medium text-gray-800">{sec.name}</span>
                                <span className="text-xs text-gray-400">· cap {sec.capacity}</span>
                                <button
                                  className="text-blue-500 hover:text-blue-700 text-xs"
                                  onClick={() => openModal('editSection', sec)}
                                >
                                  Edit
                                </button>
                                <button
                                  className="text-red-400 hover:text-red-600 text-xs"
                                  onClick={() =>
                                    setDeleting({
                                      url: `/api/sections/${sec._id}`,
                                      name: `${cls.name} – ${sec.name}`,
                                    })
                                  }
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* ── Add / Edit Modal ────────────────────────────────────────────────── */}
      <Modal
        open={!!modal}
        onClose={closeModal}
        title={
          modal === 'addClass'
            ? 'Add Class'
            : modal === 'editClass'
              ? 'Edit Class'
              : modal === 'addSection'
                ? `Add Section — ${current?.name ?? ''}`
                : modal === 'editSection'
                  ? 'Edit Section'
                  : ''
        }
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}

        {(modal === 'addClass' || modal === 'editClass') && (
          <div className="space-y-4">
            {isSuperAdmin && modal === 'addClass' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  School <span className="text-red-500">*</span>
                </label>
                <select
                  name="schoolId"
                  value={form.schoolId ?? ''}
                  onChange={handleField}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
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
              label="Class Name"
              name="name"
              value={form.name ?? ''}
              onChange={handleField}
              placeholder="e.g. Grade 1, Class 10-A"
              required
            />
            <InputField
              label="Sort Order"
              name="sortOrder"
              type="number"
              value={form.sortOrder ?? 0}
              onChange={handleField}
              hint="Lower numbers appear first in lists"
            />
          </div>
        )}

        {(modal === 'addSection' || modal === 'editSection') && (
          <div className="space-y-4">
            <InputField
              label="Section Name"
              name="name"
              value={form.name ?? ''}
              onChange={handleField}
              placeholder="e.g. A, B, Red, Blue"
              required
            />
            <InputField
              label="Capacity"
              name="capacity"
              type="number"
              value={form.capacity ?? 40}
              onChange={handleField}
              placeholder="40"
              hint="Maximum number of students in this section"
            />
          </div>
        )}

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal?.startsWith('add') ? 'Create' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      {/* ── Delete confirm ─────────────────────────────────────────────────── */}
      <ConfirmDialog item={deleting} onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />

      {/* ── Toast ──────────────────────────────────────────────────────────── */}
      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
})();
