/**
 * /fees
 *
 * Fee invoice management.
 * Lists invoices with filters; admins/accountants can record payments
 * and bulk-generate invoices from a fee plan.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | ACCOUNTANT | PARENT | STUDENT
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';
import Modal from '@/components/ui/Modal';

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_BADGE = {
  PAID: 'bg-green-100  text-green-700',
  DUE: 'bg-yellow-100 text-yellow-700',
  OVERDUE: 'bg-red-100    text-red-700',
  PARTIAL: 'bg-blue-100   text-blue-700',
  VOID: 'bg-gray-100   text-gray-500',
};

const PAY_METHODS = ['CASH', 'BANK', 'ONLINE'];

const MANAGE_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'];

const EMPTY_GEN = {
  feePlanId: '',
  periodType: 'month', // 'month' | 'term'
  month: '',
  termId: '',
  dueDate: '',
  sectionId: '',
};

const EMPTY_CHALLAN = {
  classId: '',
  sectionId: '',
  periodType: 'month',
  month: '',
  termId: '',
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

function fmt(n) {
  return typeof n === 'number' ? n.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '—';
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function FeesPage({ user }) {
  const [invoices, setInvoices] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  const canManage = MANAGE_ROLES.includes(user?.role);

  // Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterMonth, setFilterMonth] = useState('');

  // Pay modal
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', notes: '' });
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState('');
  const [lastPaymentId, setLastPaymentId] = useState(null); // for receipt link after payment

  // Invoice detail modal
  const [viewInv, setViewInv] = useState(null);

  // Generate invoices modal
  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({ ...EMPTY_GEN });
  const [genPlans, setGenPlans] = useState([]);
  const [genTerms, setGenTerms] = useState([]);
  const [genSections, setGenSections] = useState([]);
  const [genLoading, setGenLoading] = useState(false);
  const [genErr, setGenErr] = useState('');
  const [genResult, setGenResult] = useState(null); // { total, created, skipped }

  // Print challans modal
  const [challanOpen, setChallanOpen] = useState(false);
  const [challanForm, setChallanForm] = useState({ ...EMPTY_CHALLAN });
  const [challanTerms, setChallanTerms] = useState([]);
  const [challanSections, setChallanSections] = useState([]);
  const [challanLoading, setChallanLoading] = useState(false);
  const [challanErr, setChallanErr] = useState('');

  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterStatus) p.set('status', filterStatus);
      if (filterClass) p.set('classId', filterClass);
      if (filterMonth) p.set('month', filterMonth);
      const { data } = await apiClient.get(`/invoices?${p}`);
      setInvoices(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterClass, filterMonth]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    apiClient.get('/classes').then((r) => setClasses(r.data.data ?? []));
  }, []);

  // ── Generate modal helpers ───────────────────────────────────────────────────

  const openGenModal = async () => {
    setGenForm({ ...EMPTY_GEN });
    setGenErr('');
    setGenResult(null);
    setGenSections([]);
    setGenOpen(true);
    try {
      const [plRes, tmRes] = await Promise.all([
        apiClient.get('/fee-plans?limit=200&isActive=true'),
        apiClient.get('/terms?limit=200'),
      ]);
      setGenPlans(plRes.data.data ?? []);
      setGenTerms(tmRes.data.data ?? []);
    } catch {
      setGenErr('Failed to load fee plans or terms.');
    }
  };

  // When the fee plan changes, load sections for that plan's class
  useEffect(() => {
    if (!genForm.feePlanId) {
      setGenSections([]);
      return;
    }
    const plan = genPlans.find((p) => p._id === genForm.feePlanId);
    if (!plan?.classId?._id) {
      setGenSections([]);
      return;
    }
    apiClient
      .get(`/sections?classId=${plan.classId._id}&limit=100`)
      .then((r) => setGenSections(r.data.data ?? []))
      .catch(() => setGenSections([]));
  }, [genForm.feePlanId, genPlans]);

  const submitGenerate = async () => {
    setGenErr('');
    setGenLoading(true);
    try {
      const body = { feePlanId: genForm.feePlanId, dueDate: genForm.dueDate };
      if (genForm.periodType === 'month') body.month = genForm.month;
      else body.termId = genForm.termId;
      if (genForm.sectionId) body.sectionId = genForm.sectionId;

      // SUPER_ADMIN: schoolId must be in the body; derive it from the selected plan
      if (user?.role === 'SUPER_ADMIN') {
        const plan = genPlans.find((p) => p._id === genForm.feePlanId);
        if (plan?.schoolId) body.schoolId = String(plan.schoolId);
      }

      const { data } = await apiClient.post('/invoices/generate', body);
      setGenResult(data.data);
      load(); // refresh invoice list
    } catch (e) {
      setGenErr(e.response?.data?.message || e.message || 'Generation failed');
    } finally {
      setGenLoading(false);
    }
  };

  // ── Print challans helpers ───────────────────────────────────────────────────

  const openChallanModal = async () => {
    setChallanForm({ ...EMPTY_CHALLAN });
    setChallanErr('');
    setChallanSections([]);
    setChallanOpen(true);
    try {
      const tmRes = await apiClient.get('/terms?limit=200');
      setChallanTerms(tmRes.data.data ?? []);
    } catch {
      setChallanErr('Failed to load terms.');
    }
  };

  // Load sections when class changes in the challan modal
  useEffect(() => {
    if (!challanForm.classId) {
      setChallanSections([]);
      return;
    }
    apiClient
      .get(`/sections?classId=${challanForm.classId}&limit=100`)
      .then((r) => setChallanSections(r.data.data ?? []))
      .catch(() => setChallanSections([]));
  }, [challanForm.classId]);

  const printChallans = async () => {
    setChallanErr('');
    setChallanLoading(true);
    try {
      const params = { classId: challanForm.classId };
      if (challanForm.sectionId) params.sectionId = challanForm.sectionId;
      if (challanForm.periodType === 'month') params.month = challanForm.month;
      else params.termId = challanForm.termId;

      const res = await apiClient.get('/fees/challans/pdf', {
        params,
        responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setChallanOpen(false);
    } catch (e) {
      // blob error responses need to be parsed back to JSON
      if (e.response?.data instanceof Blob) {
        const text = await e.response.data.text();
        try {
          setChallanErr(JSON.parse(text).message);
        } catch {
          setChallanErr('Failed to generate challans.');
        }
      } else {
        setChallanErr(e.response?.data?.message || e.message || 'Failed to generate challans.');
      }
    } finally {
      setChallanLoading(false);
    }
  };

  // Client-side search
  const filtered = invoices.filter((inv) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      inv.studentId?.fullName?.toLowerCase().includes(q) ||
      inv.studentId?.admissionNo?.toLowerCase().includes(q)
    );
  });

  const openPay = (inv) => {
    setPayTarget(inv);
    setPayForm({ amount: inv.dueAmount ?? '', method: 'CASH', notes: '' });
    setPayErr('');
  };

  const recordPayment = async () => {
    setPaying(true);
    setPayErr('');
    try {
      const { data } = await apiClient.post(`/invoices/${payTarget._id}/pay`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        notes: payForm.notes,
      });
      setLastPaymentId(data.data?._id ?? null);
      showToast('Payment recorded successfully');
      load();
    } catch (e) {
      setPayErr(e.response?.data?.message || e.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const closePayModal = () => {
    setPayTarget(null);
    setLastPaymentId(null);
  };

  const downloadReceipt = async (paymentId) => {
    try {
      const res = await apiClient.get(`/fees/receipts/${paymentId}/pdf`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      showToast('Failed to download receipt', 'error');
    }
  };

  const columns = [
    {
      key: 'studentId',
      label: 'Student',
      render: (v) =>
        v ? (
          <div>
            <p className="font-medium text-gray-900 text-sm">{v.fullName}</p>
            <p className="text-xs text-gray-400">{v.admissionNo}</p>
          </div>
        ) : (
          '—'
        ),
    },
    { key: 'classId', label: 'Class', render: (v) => v?.name ?? '—' },
    { key: 'month', label: 'Month', render: (v) => v || '—' },
    {
      key: 'netAmount',
      label: 'Total',
      render: (v) => <span className="font-mono text-sm">{fmt(v)}</span>,
    },
    {
      key: 'paidAmount',
      label: 'Paid',
      render: (v) => <span className="font-mono text-sm text-green-700">{fmt(v)}</span>,
    },
    {
      key: 'dueAmount',
      label: 'Due',
      render: (v) => (
        <span
          className={`font-mono text-sm font-semibold ${v > 0 ? 'text-red-600' : 'text-gray-400'}`}
        >
          {fmt(v)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (v) => (
        <span
          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[v] ?? 'bg-gray-100 text-gray-600'}`}
        >
          {v}
        </span>
      ),
    },
    { key: 'dueDate', label: 'Due Date', render: (v) => v?.slice(0, 10) ?? '—' },
    {
      key: '_id',
      label: '',
      render: (_, row) => (
        <div className="flex gap-2">
          <button
            className="text-xs text-blue-600 hover:text-blue-800 font-medium"
            onClick={() => setViewInv(row)}
          >
            View
          </button>
          {canManage && ['DUE', 'OVERDUE', 'PARTIAL'].includes(row.status) && (
            <button
              className="text-xs text-green-600 hover:text-green-800 font-medium"
              onClick={() => openPay(row)}
            >
              Pay
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Fee Invoices</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} invoice{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button className="btn-primary text-sm" onClick={openGenModal}>
              + Generate Invoices
            </button>
            <button
              className="btn-secondary text-sm flex items-center gap-1.5"
              onClick={openChallanModal}
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
              Print Challans
            </button>
            <a
              href="/api/invoices/export"
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-sm"
            >
              Export XLSX
            </a>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="card mb-4 flex flex-wrap gap-3 items-center">
        <input
          className="input flex-1 min-w-[180px]"
          placeholder="Search student name or admission no…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-36"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="">All Status</option>
          {['DUE', 'OVERDUE', 'PARTIAL', 'PAID', 'VOID'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          className="input w-40"
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="month"
          className="input w-40"
          value={filterMonth}
          onChange={(e) => setFilterMonth(e.target.value)}
          placeholder="Month"
        />
        {(search || filterStatus || filterClass || filterMonth) && (
          <button
            className="text-sm text-gray-400 hover:text-gray-600"
            onClick={() => {
              setSearch('');
              setFilterStatus('');
              setFilterClass('');
              setFilterMonth('');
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
          emptyText="No invoices found."
        />
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={!!payTarget}
        onClose={closePayModal}
        title={lastPaymentId ? 'Payment Recorded' : 'Record Payment'}
      >
        {payTarget &&
          (lastPaymentId ? (
            /* ── Success state with receipt download ── */
            <div className="text-center py-4">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                <svg
                  className="h-7 w-7 text-green-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-gray-900 mb-1">Payment Recorded</h3>
              <p className="text-sm text-gray-500 mb-6">
                {payTarget.studentId?.fullName} · {fmt(Number(payForm.amount))} received
              </p>
              <div className="flex justify-center gap-3">
                <button
                  className="btn-primary text-sm flex items-center gap-2"
                  onClick={() => downloadReceipt(lastPaymentId)}
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h4a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"
                    />
                  </svg>
                  Download Receipt
                </button>
                <button className="btn-secondary text-sm" onClick={closePayModal}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            /* ── Payment form ── */
            <div>
              <div className="bg-gray-50 rounded-lg p-3 mb-4 text-sm">
                <p className="font-medium text-gray-800">{payTarget.studentId?.fullName}</p>
                <p className="text-gray-500">
                  {payTarget.month || 'Manual invoice'} · Due:{' '}
                  <span className="font-semibold text-red-600">{fmt(payTarget.dueAmount)}</span>
                </p>
              </div>
              {payErr && (
                <div className="mb-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {payErr}
                </div>
              )}
              <div className="space-y-4">
                <div>
                  <label className="label">
                    Amount <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    className="input w-full"
                    placeholder={`Max: ${payTarget.dueAmount}`}
                    value={payForm.amount}
                    onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label">
                    Payment Method <span className="text-red-500">*</span>
                  </label>
                  <select
                    className="input w-full"
                    value={payForm.method}
                    onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Notes</label>
                  <input
                    className="input w-full"
                    placeholder="Optional notes"
                    value={payForm.notes}
                    onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
                <button className="btn-secondary" onClick={closePayModal} disabled={paying}>
                  Cancel
                </button>
                <button className="btn-primary" onClick={recordPayment} disabled={paying}>
                  {paying ? 'Saving…' : 'Record Payment'}
                </button>
              </div>
            </div>
          ))}
      </Modal>

      {/* Invoice Detail Modal */}
      <Modal open={!!viewInv} onClose={() => setViewInv(null)} title="Invoice Details" size="lg">
        {viewInv && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="label">Student</span>
                <p className="font-medium">{viewInv.studentId?.fullName}</p>
              </div>
              <div>
                <span className="label">Admission No</span>
                <p>{viewInv.studentId?.admissionNo}</p>
              </div>
              <div>
                <span className="label">Class</span>
                <p>{viewInv.classId?.name ?? '—'}</p>
              </div>
              <div>
                <span className="label">Month</span>
                <p>{viewInv.month || '—'}</p>
              </div>
              <div>
                <span className="label">Due Date</span>
                <p>{viewInv.dueDate?.slice(0, 10) ?? '—'}</p>
              </div>
              <div>
                <span className="label">Status</span>
                <span
                  className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[viewInv.status] ?? ''}`}
                >
                  {viewInv.status}
                </span>
              </div>
            </div>
            <div className="border-t border-gray-100 pt-3">
              <div className="flex justify-between text-sm py-1">
                <span className="text-gray-500">Net Amount</span>
                <span className="font-mono font-medium">{fmt(viewInv.netAmount)}</span>
              </div>
              <div className="flex justify-between text-sm py-1">
                <span className="text-gray-500">Paid</span>
                <span className="font-mono text-green-700">{fmt(viewInv.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-sm py-1 font-semibold">
                <span>Due</span>
                <span className="font-mono text-red-600">{fmt(viewInv.dueAmount)}</span>
              </div>
            </div>
            {viewInv.notes && (
              <div className="text-sm text-gray-500 bg-gray-50 rounded p-3">{viewInv.notes}</div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              {canManage && ['DUE', 'OVERDUE', 'PARTIAL'].includes(viewInv.status) && (
                <button
                  className="btn-primary text-sm"
                  onClick={() => {
                    setViewInv(null);
                    openPay(viewInv);
                  }}
                >
                  Record Payment
                </button>
              )}
              <button className="btn-secondary" onClick={() => setViewInv(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Generate Invoices Modal */}
      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Generate Invoices" size="lg">
        {genResult ? (
          /* ── Success result screen ── */
          <div className="text-center py-6">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
              <svg
                className="h-7 w-7 text-green-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-1">Invoices Generated</h3>
            <p className="text-sm text-gray-500 mb-6">
              {genResult.total} student{genResult.total !== 1 ? 's' : ''} processed
            </p>
            <div className="flex justify-center gap-6 mb-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">{genResult.created}</p>
                <p className="text-xs text-gray-500 mt-0.5">Created</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-yellow-500">{genResult.skipped}</p>
                <p className="text-xs text-gray-500 mt-0.5">Already existed (skipped)</p>
              </div>
            </div>
            <div className="flex justify-center gap-3">
              <button
                className="btn-secondary"
                onClick={() => {
                  setGenResult(null);
                  setGenForm({ ...EMPTY_GEN });
                }}
              >
                Generate Again
              </button>
              <button className="btn-primary" onClick={() => setGenOpen(false)}>
                Done
              </button>
            </div>
          </div>
        ) : (
          /* ── Form ── */
          <div className="space-y-5">
            {genErr && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {genErr}
              </div>
            )}

            {/* Fee Plan */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Fee Plan <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={genForm.feePlanId}
                onChange={(e) =>
                  setGenForm((f) => ({ ...f, feePlanId: e.target.value, sectionId: '' }))
                }
              >
                <option value="">— Select a fee plan —</option>
                {genPlans.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} · {p.classId?.name ?? '?'} · {p.academicYearId?.name ?? '?'}
                  </option>
                ))}
              </select>
              {genPlans.length === 0 && !genErr && (
                <p className="text-xs text-gray-400 mt-1">
                  No active fee plans found. Create and activate one first.
                </p>
              )}
            </div>

            {/* Billing period type */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Billing Period <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="periodType"
                    value="month"
                    checked={genForm.periodType === 'month'}
                    onChange={() => setGenForm((f) => ({ ...f, periodType: 'month', termId: '' }))}
                    className="accent-blue-600"
                  />
                  Monthly
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="periodType"
                    value="term"
                    checked={genForm.periodType === 'term'}
                    onChange={() => setGenForm((f) => ({ ...f, periodType: 'term', month: '' }))}
                    className="accent-blue-600"
                  />
                  By Term
                </label>
              </div>
            </div>

            {/* Month or Term */}
            {genForm.periodType === 'month' ? (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Month <span className="text-red-500">*</span>
                </label>
                <input
                  type="month"
                  className="input w-full"
                  value={genForm.month}
                  onChange={(e) => setGenForm((f) => ({ ...f, month: e.target.value }))}
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Term <span className="text-red-500">*</span>
                </label>
                <select
                  className="input w-full"
                  value={genForm.termId}
                  onChange={(e) => setGenForm((f) => ({ ...f, termId: e.target.value }))}
                >
                  <option value="">— Select a term —</option>
                  {genTerms.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {genTerms.length === 0 && !genErr && (
                  <p className="text-xs text-gray-400 mt-1">
                    No terms found. Add terms under System → Terms.
                  </p>
                )}
              </div>
            )}

            {/* Due Date */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Due Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                className="input w-full"
                value={genForm.dueDate}
                onChange={(e) => setGenForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </div>

            {/* Section (optional) */}
            {genSections.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Section{' '}
                  <span className="text-xs text-gray-400">
                    (optional — leave blank for all sections)
                  </span>
                </label>
                <select
                  className="input w-full"
                  value={genForm.sectionId}
                  onChange={(e) => setGenForm((f) => ({ ...f, sectionId: e.target.value }))}
                >
                  <option value="">All Sections</option>
                  {genSections.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 text-xs text-blue-700">
              One invoice will be created for every <strong>active student</strong> in the selected
              fee plan&apos;s class. Students who already have an invoice for this period will be
              skipped automatically.
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
              <button
                className="btn-secondary"
                onClick={() => setGenOpen(false)}
                disabled={genLoading}
              >
                Cancel
              </button>
              <button className="btn-primary" onClick={submitGenerate} disabled={genLoading}>
                {genLoading ? 'Generating…' : 'Generate Invoices'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Print Challans Modal */}
      <Modal
        open={challanOpen}
        onClose={() => setChallanOpen(false)}
        title="Print Fee Challans"
        size="lg"
      >
        <div className="space-y-5">
          {challanErr && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {challanErr}
            </div>
          )}

          <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 text-xs text-blue-700">
            Generates a printable PDF with one fee challan per student. 2 challans fit per A4 page.
            Students must already have invoices generated for the selected period.
          </div>

          {/* Class */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Class <span className="text-red-500">*</span>
            </label>
            <select
              className="input w-full"
              value={challanForm.classId}
              onChange={(e) =>
                setChallanForm((f) => ({ ...f, classId: e.target.value, sectionId: '' }))
              }
            >
              <option value="">— Select a class —</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Section (optional, shows only when class has sections) */}
          {challanSections.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Section{' '}
                <span className="text-xs text-gray-400">
                  (optional — leave blank for all sections)
                </span>
              </label>
              <select
                className="input w-full"
                value={challanForm.sectionId}
                onChange={(e) => setChallanForm((f) => ({ ...f, sectionId: e.target.value }))}
              >
                <option value="">All Sections</option>
                {challanSections.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Billing period type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Billing Period <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="challanPeriodType"
                  value="month"
                  checked={challanForm.periodType === 'month'}
                  onChange={() =>
                    setChallanForm((f) => ({ ...f, periodType: 'month', termId: '' }))
                  }
                  className="accent-blue-600"
                />
                Monthly
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="challanPeriodType"
                  value="term"
                  checked={challanForm.periodType === 'term'}
                  onChange={() => setChallanForm((f) => ({ ...f, periodType: 'term', month: '' }))}
                  className="accent-blue-600"
                />
                By Term
              </label>
            </div>
          </div>

          {/* Month or Term */}
          {challanForm.periodType === 'month' ? (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Month <span className="text-red-500">*</span>
              </label>
              <input
                type="month"
                className="input w-full"
                value={challanForm.month}
                onChange={(e) => setChallanForm((f) => ({ ...f, month: e.target.value }))}
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Term <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={challanForm.termId}
                onChange={(e) => setChallanForm((f) => ({ ...f, termId: e.target.value }))}
              >
                <option value="">— Select a term —</option>
                {challanTerms.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              className="btn-secondary"
              onClick={() => setChallanOpen(false)}
              disabled={challanLoading}
            >
              Cancel
            </button>
            <button
              className="btn-primary flex items-center gap-2"
              onClick={printChallans}
              disabled={challanLoading}
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
              {challanLoading ? 'Generating PDF…' : 'Generate & Print'}
            </button>
          </div>
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT', 'STUDENT'],
})();
