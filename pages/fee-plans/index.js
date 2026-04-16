/**
 * /fee-plans
 * Fee plan management — define fee structures per class per academic year.
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT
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
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Fee Plan</h3>
        <p className="text-sm text-gray-600 mb-6">
          Delete <strong>{item.name}</strong>? Already generated invoices will not be affected.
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

const EMPTY_ITEM = { feeType: '', description: '', amount: '' };

export default function FeePlansPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [plans, setPlans] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterYear, setFilterYear] = useState('');

  const [modal, setModal] = useState(null);
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState({});
  const [items, setItems] = useState([{ ...EMPTY_ITEM }]);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const q = filterYear ? `?academicYearId=${filterYear}&limit=100` : '?limit=100';
      const [pl, yr, cl, sc] = await Promise.all([
        apiClient.get(`/fee-plans${q}`),
        apiClient.get('/academic-years?limit=100'),
        apiClient.get('/classes?limit=100'),
        isSuperAdmin ? apiClient.get('/schools?limit=100') : Promise.resolve(null),
      ]);
      setPlans(pl.data.data ?? []);
      setAcademicYears(yr.data.data ?? []);
      setClasses(cl.data.data ?? []);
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
      classId: '',
      isActive: true,
      ...(isSuperAdmin ? { schoolId: '' } : {}),
    });
    setItems([{ ...EMPTY_ITEM }]);
    setFormErr('');
    setModal('add');
  };

  const openEdit = (p) => {
    setForm({
      name: p.name,
      academicYearId: p.academicYearId?._id ?? p.academicYearId ?? '',
      classId: p.classId?._id ?? p.classId ?? '',
      isActive: p.isActive ?? true,
    });
    setItems(
      (p.items ?? []).map((i) => ({
        feeType: i.feeType,
        description: i.description ?? '',
        amount: String(i.amount),
      }))
    );
    setCurrent(p);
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

  const setItem = (idx, field, val) =>
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));

  const addItem = () => setItems((p) => [...p, { ...EMPTY_ITEM }]);
  const removeItem = (idx) => setItems((p) => p.filter((_, i) => i !== idx));

  const total = items.reduce((s, it) => s + (parseFloat(it.amount) || 0), 0);

  const save = async () => {
    setSaving(true);
    setFormErr('');
    try {
      const parsedItems = items.map((it) => ({
        feeType: it.feeType.trim(),
        description: it.description.trim() || undefined,
        amount: parseFloat(it.amount) || 0,
      }));
      const body = {
        name: form.name,
        academicYearId: form.academicYearId,
        classId: form.classId,
        isActive: form.isActive,
        items: parsedItems,
        ...(isSuperAdmin && modal === 'add' ? { schoolId: form.schoolId } : {}),
      };
      if (modal === 'add') await apiClient.post('/fee-plans', body);
      else
        await apiClient.patch(`/fee-plans/${current._id}`, {
          name: form.name,
          items: parsedItems,
          isActive: form.isActive,
        });
      closeModal();
      showToast(modal === 'add' ? 'Fee plan created' : 'Fee plan updated');
      load();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await apiClient.delete(`/fee-plans/${deleting._id}`);
      setDeleting(null);
      showToast('Fee plan deleted');
      load();
    } catch (e) {
      showToast(e.response?.data?.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  const toggle = (id) => setExpanded((p) => ({ ...p, [id]: !p[id] }));
  const displayed = filterYear
    ? plans.filter((p) => (p.academicYearId?._id ?? p.academicYearId) === filterYear)
    : plans;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Fee Plans</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {displayed.length} plan{displayed.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Fee Plan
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
          <p className="text-gray-500 font-medium">No fee plans yet</p>
          <p className="text-sm text-gray-400 mt-1">
            Create a fee plan to bulk-generate invoices for a class.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {displayed.map((p) => {
            const planTotal = (p.items ?? []).reduce((s, i) => s + (i.amount ?? 0), 0);
            const isOpen = !!expanded[p._id];
            return (
              <div key={p._id} className="card p-0 overflow-hidden border border-gray-200">
                <div className="flex items-center gap-3 px-4 py-3">
                  <button
                    className="text-gray-400 hover:text-gray-600 shrink-0"
                    onClick={() => toggle(p._id)}
                  >
                    <svg
                      className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-gray-900">{p.name}</span>
                    <span className="ml-2 text-xs text-gray-500">
                      {p.classId?.name ?? '—'} · {p.academicYearId?.name ?? '—'}
                    </span>
                    {!p.isActive && (
                      <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-xs bg-gray-100 text-gray-500">
                        Inactive
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-semibold text-gray-700 shrink-0">
                    {planTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  <div className="flex gap-2 shrink-0">
                    <button className="btn-secondary text-xs py-1 px-3" onClick={() => openEdit(p)}>
                      Edit
                    </button>
                    <button
                      className="text-xs py-1 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      onClick={() => setDeleting(p)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-gray-500">
                          <th className="text-left pb-2 font-medium">Fee Type</th>
                          <th className="text-left pb-2 font-medium">Description</th>
                          <th className="text-right pb-2 font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {(p.items ?? []).map((it, i) => (
                          <tr key={i}>
                            <td className="py-1.5 text-gray-800 font-medium">{it.feeType}</td>
                            <td className="py-1.5 text-gray-500">{it.description || '—'}</td>
                            <td className="py-1.5 text-right text-gray-800">
                              {it.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Fee Plan' : 'Edit Fee Plan'}
        size="lg"
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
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
          <InputField
            label="Plan Name"
            {...f('name')}
            placeholder="e.g. Standard Fee 2025"
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Academic Year <span className="text-red-500">*</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.academicYearId ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, academicYearId: e.target.value }))}
                disabled={modal === 'edit'}
              >
                <option value="">— Select —</option>
                {academicYears.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Class <span className="text-red-500">*</span>
              </label>
              <select
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={form.classId ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))}
                disabled={modal === 'edit'}
              >
                <option value="">— Select —</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fee items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-gray-700">
                Fee Items <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                onClick={addItem}
              >
                + Add Item
              </button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <input
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Fee type (e.g. Tuition)"
                    value={it.feeType}
                    onChange={(e) => setItem(idx, 'feeType', e.target.value)}
                  />
                  <input
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Description (optional)"
                    value={it.description}
                    onChange={(e) => setItem(idx, 'description', e.target.value)}
                  />
                  <input
                    className="w-28 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Amount"
                    type="number"
                    min="0"
                    value={it.amount}
                    onChange={(e) => setItem(idx, 'amount', e.target.value)}
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      className="text-red-400 hover:text-red-600 text-lg leading-none mt-2"
                      onClick={() => removeItem(idx)}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end mt-2 text-sm font-semibold text-gray-700">
              Total: {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive ?? true}
              onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
              className="rounded border-gray-300"
            />
            Mark as active
          </label>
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

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'],
})();
