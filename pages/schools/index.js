/**
 * /schools
 *
 * Schools management — SUPER_ADMIN only.
 * Create, view, and manage school tenants on the platform.
 */

import { useState, useEffect } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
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

const TYPE_LABELS = { primary: 'Primary', secondary: 'Secondary', mixed: 'Mixed' };
const STATUS_COLORS = {
  ACTIVE: 'bg-green-100 text-green-700',
  TRIAL: 'bg-blue-100 text-blue-700',
  SUSPENDED: 'bg-yellow-100 text-yellow-700',
  CANCELLED: 'bg-red-100 text-red-700',
};

// ─── Page ────────────────────────────────────────────────────────────────────

export default function SchoolsPage() {
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Load ───────────────────────────────────────────────────────────────────

  const load = async (q = '') => {
    setLoading(true);
    try {
      const res = await apiClient.get(
        `/schools?limit=100&active=all${q ? `&search=${encodeURIComponent(q)}` : ''}`
      );
      setSchools(res.data.data ?? []);
    } catch {
      showToast('Failed to load schools', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => load(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // ── Form ───────────────────────────────────────────────────────────────────

  const openModal = () => {
    setForm({ name: '', code: '', type: 'mixed', contactEmail: '', contactPhone: '', city: '' });
    setFormErr('');
    setModal(true);
  };

  const handleField = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setFormErr('');
    try {
      const body = {
        name: form.name,
        code: form.code,
        type: form.type,
        contactEmail: form.contactEmail,
        contactPhone: form.contactPhone,
      };
      if (form.city) body.address = { city: form.city };

      await apiClient.post('/schools', body);
      setModal(false);
      showToast('School created successfully');
      load(search);
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Schools</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {schools.length} school{schools.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openModal}>
          + Add School
        </button>
      </div>

      {/* Search */}
      <div className="mb-4">
        <input
          type="text"
          placeholder="Search by name or code…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-sm border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="card py-16 text-center text-gray-400 text-sm">Loading…</div>
      ) : schools.length === 0 ? (
        <div className="card py-16 text-center">
          <p className="text-gray-500 font-medium">No schools yet</p>
          <p className="text-sm text-gray-400 mt-1">Click "Add School" to create the first one.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Name</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Code</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Type</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Plan</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {schools.map((s) => (
                <tr key={s._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{s.name}</td>
                  <td className="px-4 py-3 text-gray-500 font-mono text-xs">{s.code}</td>
                  <td className="px-4 py-3 text-gray-600">{TYPE_LABELS[s.type] ?? s.type}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[s.subscriptionStatus] ?? 'bg-gray-100 text-gray-600'}`}
                    >
                      {s.subscriptionStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{s.plan}</td>
                  <td className="px-4 py-3 text-gray-500">
                    {s.contactEmail || s.contactPhone || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add School Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title="Add School">
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}

        <div className="space-y-4">
          <InputField
            label="School Name"
            name="name"
            value={form.name ?? ''}
            onChange={handleField}
            placeholder="e.g. Greenwood High School"
            required
          />
          <InputField
            label="School Code"
            name="code"
            value={form.code ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
            placeholder="e.g. GHS01  (2–12 letters/digits)"
            hint="Unique short identifier — uppercase letters and digits only"
            required
          />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select
              name="type"
              value={form.type ?? 'mixed'}
              onChange={handleField}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="primary">Primary</option>
              <option value="secondary">Secondary</option>
              <option value="mixed">Mixed</option>
            </select>
          </div>
          <InputField
            label="City"
            name="city"
            value={form.city ?? ''}
            onChange={handleField}
            placeholder="e.g. New York"
          />
          <InputField
            label="Contact Email"
            name="contactEmail"
            type="email"
            value={form.contactEmail ?? ''}
            onChange={handleField}
            placeholder="admin@school.edu"
          />
          <InputField
            label="Contact Phone"
            name="contactPhone"
            value={form.contactPhone ?? ''}
            onChange={handleField}
            placeholder="+1 555 000 0000"
          />
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={() => setModal(false)} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Creating…' : 'Create School'}
          </button>
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({ roles: ['SUPER_ADMIN'] })();
