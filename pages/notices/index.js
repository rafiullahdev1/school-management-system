/**
 * /notices
 *
 * Notice board — view, publish, and delete notices.
 * All authenticated roles can view.
 * SUPER_ADMIN | SCHOOL_ADMIN | TEACHER can publish.
 *
 * Access: all authenticated roles
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import Modal from '@/components/ui/Modal';

// ─── Constants ────────────────────────────────────────────────────────────────

const AUDIENCE_OPTIONS = ['ALL', 'TEACHERS', 'PARENTS', 'STUDENTS'];

const AUDIENCE_BADGE = {
  ALL: 'bg-blue-100 text-blue-700',
  TEACHERS: 'bg-purple-100 text-purple-700',
  PARENTS: 'bg-green-100 text-green-700',
  STUDENTS: 'bg-yellow-100 text-yellow-700',
};

const WRITE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'];

const EMPTY_FORM = { title: '', message: '', audience: 'ALL', classId: '' };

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

function Badge({ text, className }) {
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${className}`}>
      {text}
    </span>
  );
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function NoticesPage({ user }) {
  const [notices, setNotices] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterAud, setFilterAud] = useState('');

  const [modal, setModal] = useState(null); // 'add' | 'view'
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const canWrite = WRITE_ROLES.includes(user?.role);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/notices');
      setNotices(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (canWrite) {
      apiClient.get('/classes').then((r) => setClasses(r.data.data ?? []));
    }
  }, [canWrite]);

  const filtered = notices.filter((n) => {
    if (filterAud && n.audience !== filterAud) return false;
    if (search) {
      const q = search.toLowerCase();
      return n.title?.toLowerCase().includes(q) || n.message?.toLowerCase().includes(q);
    }
    return true;
  });

  const openAdd = () => {
    setModal('add');
    setCurrent(null);
    setForm(EMPTY_FORM);
    setFormErr('');
  };

  const openView = (n) => {
    setModal('view');
    setCurrent(n);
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
        title: form.title.trim(),
        message: form.message.trim(),
        audience: form.audience,
        ...(form.classId ? { classId: form.classId } : {}),
      };
      await apiClient.post('/notices', body);
      closeModal();
      showToast('Notice published');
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
      await apiClient.delete(`/notices/${deleting._id}`);
      setDeleting(null);
      showToast('Notice deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notice Board</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} notice{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
        {canWrite && (
          <button className="btn-primary" onClick={openAdd}>
            + Publish Notice
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card mb-4 flex flex-wrap gap-3 items-center">
        <input
          className="input flex-1 min-w-[180px]"
          placeholder="Search notices…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-40"
          value={filterAud}
          onChange={(e) => setFilterAud(e.target.value)}
        >
          <option value="">All Audience</option>
          {AUDIENCE_OPTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        {(search || filterAud) && (
          <button
            className="text-sm text-gray-400 hover:text-gray-600"
            onClick={() => {
              setSearch('');
              setFilterAud('');
            }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Notice cards */}
      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No notices found</p>
          {canWrite && (
            <p className="text-sm text-gray-400 mt-1">Click "+ Publish Notice" to add one.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => (
            <div
              key={n._id}
              className="card hover:border-gray-300 transition-colors cursor-pointer"
              onClick={() => openView(n)}
            >
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h3 className="font-semibold text-gray-900 text-sm">{n.title}</h3>
                    <Badge
                      text={n.audience}
                      className={AUDIENCE_BADGE[n.audience] ?? 'bg-gray-100 text-gray-600'}
                    />
                    {n.classId && (
                      <Badge text={`Class targeted`} className="bg-orange-100 text-orange-700" />
                    )}
                  </div>
                  <p className="text-sm text-gray-500 line-clamp-2">{n.message}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    {timeAgo(n.publishedAt ?? n.createdAt)}
                  </p>
                </div>
                {canWrite && (
                  <button
                    className="shrink-0 text-xs text-red-400 hover:text-red-600 px-2 py-1"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleting(n);
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View Modal */}
      <Modal open={modal === 'view'} onClose={closeModal} title={current?.title ?? ''} size="lg">
        {current && (
          <div>
            <div className="flex items-center gap-2 mb-4">
              <Badge
                text={current.audience}
                className={AUDIENCE_BADGE[current.audience] ?? 'bg-gray-100 text-gray-600'}
              />
              <span className="text-xs text-gray-400">
                {timeAgo(current.publishedAt ?? current.createdAt)}
              </span>
            </div>
            <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed bg-gray-50 rounded-lg p-4">
              {current.message}
            </div>
            <div className="flex justify-end mt-4">
              <button className="btn-secondary" onClick={closeModal}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Publish Modal */}
      <Modal open={modal === 'add'} onClose={closeModal} title="Publish Notice" size="lg">
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}
        <div className="space-y-4">
          <div>
            <label className="label">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              className="input w-full"
              placeholder="Notice title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">
              Message <span className="text-red-500">*</span>
            </label>
            <textarea
              className="input w-full h-32 resize-none"
              placeholder="Write your notice here…"
              value={form.message}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">
                Audience <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.audience}
                onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value }))}
              >
                {AUDIENCE_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                Target Class <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <select
                className="input w-full"
                value={form.classId}
                onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
              >
                <option value="">All Classes (school-wide)</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </Modal>

      {/* Delete confirm */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Notice</h3>
            <p className="text-sm text-gray-600 mb-6">
              Delete "<strong>{deleting.title}</strong>"? This cannot be undone.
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

export const getServerSideProps = withAuthPage({ roles: [] })();
