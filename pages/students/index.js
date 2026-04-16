/**
 * /students
 *
 * Student management — list, add, edit, delete.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */

import { useState, useEffect, useCallback } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';
import DataTable from '@/components/tables/DataTable';
import InputField from '@/components/forms/InputField';
import Modal from '@/components/ui/Modal';

// ─── Constants ────────────────────────────────────────────────────────────────

const GENDER_OPTIONS = ['MALE', 'FEMALE', 'OTHER'];
const STATUS_OPTIONS = ['ACTIVE', 'TRANSFERRED', 'ALUMNI', 'DROPPED'];

const STATUS_BADGE = {
  ACTIVE: 'bg-green-100  text-green-700',
  TRANSFERRED: 'bg-blue-100   text-blue-700',
  ALUMNI: 'bg-purple-100 text-purple-700',
  DROPPED: 'bg-red-100    text-red-700',
};

const GENDER_BADGE = {
  MALE: 'bg-sky-100   text-sky-700',
  FEMALE: 'bg-pink-100  text-pink-700',
  OTHER: 'bg-gray-100  text-gray-600',
};

const EMPTY_FORM = {
  schoolId: '',
  fullName: '',
  dob: '',
  gender: '',
  academicYearId: '',
  classId: '',
  sectionId: '',
  address: '',
  city: '',
  status: 'ACTIVE',
  g0name: '',
  g0phone: '',
  g0relation: '',
  g1name: '',
  g1phone: '',
  g1relation: '',
};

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

function SectionLabel({ label, className = '' }) {
  return (
    <p className={`text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 ${className}`}>
      {label}
    </p>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function StudentsPage({ user }) {
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  // ── Data ────────────────────────────────────────────────────────────────────
  const [students, setStudents] = useState([]);
  const [schools, setSchools] = useState([]);
  const [classes, setClasses] = useState([]);
  const [allSections, setAllSections] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [loading, setLoading] = useState(true);

  // ── Filters ─────────────────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // ── Modal ────────────────────────────────────────────────────────────────────
  const [modal, setModal] = useState(null); // 'add' | 'edit'
  const [current, setCurrent] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Sections available in the form (driven by form.classId)
  const [formSections, setFormSections] = useState([]);

  // ── Delete / Toast ───────────────────────────────────────────────────────────
  const [deleting, setDeleting] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── Load lookup tables ────────────────────────────────────────────────────
  // SUPER_ADMIN: fetch schools on mount; classes/sections/years load when a
  // school is selected in the form (see effect below).
  // Others: fetch all three immediately (JWT scopes them automatically).
  useEffect(() => {
    if (isSuperAdmin) {
      apiClient.get('/schools?limit=100').then((r) => setSchools(r.data.data ?? []));
    } else {
      Promise.all([
        apiClient.get('/classes'),
        apiClient.get('/sections'),
        apiClient.get('/academic-years'),
      ]).then(([c, s, a]) => {
        setClasses(c.data.data ?? []);
        setAllSections(s.data.data ?? []);
        setAcademicYears(a.data.data ?? []);
      });
    }
  }, [isSuperAdmin]);

  // SUPER_ADMIN: when school selection changes in the form, load scoped lookups
  useEffect(() => {
    if (!isSuperAdmin || !form.schoolId) return;
    const q = `?schoolId=${form.schoolId}&limit=200`;
    Promise.all([
      apiClient.get(`/classes${q}`),
      apiClient.get(`/sections${q}`),
      apiClient.get(`/academic-years${q}`),
    ]).then(([c, s, a]) => {
      setClasses(c.data.data ?? []);
      setAllSections(s.data.data ?? []);
      setAcademicYears(a.data.data ?? []);
      // Reset dependent fields when school changes
      setForm((f) => ({ ...f, academicYearId: '', classId: '', sectionId: '' }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.schoolId]);

  // ── Load students ────────────────────────────────────────────────────────────
  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/students');
      setStudents(data.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  // ── Cascade sections when classId changes in form ─────────────────────────────
  useEffect(() => {
    if (!form.classId) {
      setFormSections([]);
      return;
    }
    setFormSections(allSections.filter((s) => (s.classId?._id ?? s.classId) === form.classId));
    // Reset sectionId if it no longer belongs to the chosen class
    setForm((f) => ({ ...f, sectionId: '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.classId, allSections]);

  // ── Sections for filter bar (driven by filterClass) ───────────────────────────
  const filterSections = filterClass
    ? allSections.filter((s) => (s.classId?._id ?? s.classId) === filterClass)
    : [];

  // ── Client-side filtering ────────────────────────────────────────────────────
  const filtered = students.filter((st) => {
    if (filterStatus && st.status !== filterStatus) return false;
    if (filterClass && (st.classId?._id ?? st.classId) !== filterClass) return false;
    if (filterSection && (st.sectionId?._id ?? st.sectionId) !== filterSection) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!st.fullName?.toLowerCase().includes(q) && !st.admissionNo?.toLowerCase().includes(q))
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

  const openEdit = (st) => {
    setModal('edit');
    setCurrent(st);
    const g = st.guardianContacts ?? [];
    setForm({
      admissionNo: st.admissionNo ?? '',
      fullName: st.fullName ?? '',
      dob: st.dob ? st.dob.slice(0, 10) : '',
      gender: st.gender ?? '',
      academicYearId: st.academicYearId?._id ?? st.academicYearId ?? '',
      classId: st.classId?._id ?? st.classId ?? '',
      sectionId: st.sectionId?._id ?? st.sectionId ?? '',
      address: st.address ?? '',
      city: st.city ?? '',
      status: st.status ?? 'ACTIVE',
      g0name: g[0]?.name ?? '',
      g0phone: g[0]?.phone ?? '',
      g0relation: g[0]?.relation ?? '',
      g1name: g[1]?.name ?? '',
      g1phone: g[1]?.phone ?? '',
      g1relation: g[1]?.relation ?? '',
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
      const guardianContacts = [];
      if (form.g0name?.trim() || form.g0phone?.trim()) {
        guardianContacts.push({
          name: form.g0name.trim() || 'Guardian',
          phone: form.g0phone.trim() || '',
          relation: form.g0relation.trim() || 'Guardian',
        });
      }
      if (form.g1name?.trim() || form.g1phone?.trim()) {
        guardianContacts.push({
          name: form.g1name.trim() || 'Guardian',
          phone: form.g1phone.trim() || '',
          relation: form.g1relation.trim() || 'Guardian',
        });
      }

      const body = {
        ...(isSuperAdmin && modal === 'add' ? { schoolId: form.schoolId } : {}),
        fullName: form.fullName.trim(),
        dob: form.dob,
        gender: form.gender,
        academicYearId: form.academicYearId,
        classId: form.classId,
        sectionId: form.sectionId,
        status: form.status,
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
        ...(form.city.trim() ? { city: form.city.trim() } : {}),
        ...(guardianContacts.length ? { guardianContacts } : {}),
      };

      if (modal === 'add') {
        await apiClient.post('/students', body);
      } else {
        await apiClient.patch(`/students/${current._id}`, body);
      }
      closeModal();
      showToast(modal === 'add' ? 'Student added successfully' : 'Student updated');
      loadStudents();
    } catch (e) {
      setFormErr(e.response?.data?.message || e.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await apiClient.delete(`/students/${deleting._id}`);
      setDeleting(null);
      showToast('Student deleted');
      loadStudents();
    } catch (e) {
      showToast(e.response?.data?.message || e.message || 'Delete failed', 'error');
      setDeleting(null);
    }
  };

  // ── Table columns ─────────────────────────────────────────────────────────────
  const columns = [
    { key: 'admissionNo', label: 'Admission No' },
    { key: 'fullName', label: 'Name' },
    {
      key: 'classId',
      label: 'Class / Section',
      render: (_, row) => {
        const c = row.classId?.name ?? '';
        const s = row.sectionId?.name ?? '';
        return c ? `${c}${s ? ` – ${s}` : ''}` : '—';
      },
    },
    {
      key: 'gender',
      label: 'Gender',
      render: (v) =>
        v ? <Badge text={v} className={GENDER_BADGE[v] ?? 'bg-gray-100 text-gray-600'} /> : '—',
    },
    {
      key: 'status',
      label: 'Status',
      render: (v) => <Badge text={v} className={STATUS_BADGE[v] ?? 'bg-gray-100 text-gray-600'} />,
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
          <h1 className="text-2xl font-bold text-gray-900">Students</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {filtered.length} of {students.length} student{students.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/students/import" className="btn-secondary text-sm">
            Import CSV
          </a>
          <button className="btn-primary" onClick={openAdd}>
            + Add Student
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-4 flex flex-wrap gap-3 items-center">
        <input
          className="input flex-1 min-w-[200px]"
          placeholder="Search name or admission no…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-44"
          value={filterClass}
          onChange={(e) => {
            setFilterClass(e.target.value);
            setFilterSection('');
          }}
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className="input w-36"
          value={filterSection}
          onChange={(e) => setFilterSection(e.target.value)}
          disabled={!filterClass}
        >
          <option value="">All Sections</option>
          {filterSections.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          className="input w-40"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="">All Status</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {(search || filterClass || filterSection || filterStatus) && (
          <button
            className="text-sm text-gray-400 hover:text-gray-600"
            onClick={() => {
              setSearch('');
              setFilterClass('');
              setFilterSection('');
              setFilterStatus('');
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
          emptyText="No students match your filters."
        />
      </div>

      {/* ── Add / Edit Modal ─────────────────────────────────────────────────── */}
      <Modal
        open={!!modal}
        onClose={closeModal}
        title={modal === 'add' ? 'Add Student' : 'Edit Student'}
        size="lg"
      >
        {formErr && (
          <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {formErr}
          </div>
        )}

        <div className="space-y-5 max-h-[62vh] overflow-y-auto pr-1">
          {/* Basic info */}
          <SectionLabel label="Basic Information" />
          {isSuperAdmin && modal === 'add' && (
            <div>
              <label className="label">
                School <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.schoolId}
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
          {modal === 'edit' && form.admissionNo && (
            <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm">
              <span className="text-gray-500 font-medium">Admission No:</span>
              <span className="font-mono font-semibold text-gray-800">{form.admissionNo}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              label="Full Name"
              {...field('fullName')}
              placeholder="Student's full name"
              required
            />
            <InputField label="Date of Birth" {...field('dob')} type="date" required />
            <div>
              <label className="label">
                Gender <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
              >
                <option value="">Select gender</option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Enrollment */}
          <SectionLabel label="Enrollment" className="mt-1" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="label">
                Academic Year <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.academicYearId}
                onChange={(e) => setForm((f) => ({ ...f, academicYearId: e.target.value }))}
              >
                <option value="">Select year</option>
                {academicYears.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                Class <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.classId}
                onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
              >
                <option value="">Select class</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                Section <span className="text-red-500">*</span>
              </label>
              <select
                className="input w-full"
                value={form.sectionId}
                onChange={(e) => setForm((f) => ({ ...f, sectionId: e.target.value }))}
                disabled={!form.classId}
              >
                <option value="">{form.classId ? 'Select section' : 'Choose class first'}</option>
                {formSections.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="label">Status</label>
              <select
                className="input w-full"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <InputField label="City" {...field('city')} placeholder="City (optional)" />
            <InputField label="Address" {...field('address')} placeholder="Address (optional)" />
          </div>

          {/* Guardians */}
          <SectionLabel label="Guardian / Parent" className="mt-1" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InputField label="Guardian 1 – Name" {...field('g0name')} placeholder="Full name" />
            <InputField
              label="Guardian 1 – Phone"
              {...field('g0phone')}
              placeholder="+1234567890"
            />
            <InputField
              label="Guardian 1 – Relation"
              {...field('g0relation')}
              placeholder="Father / Mother…"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InputField
              label="Guardian 2 – Name"
              {...field('g1name')}
              placeholder="Full name (optional)"
            />
            <InputField
              label="Guardian 2 – Phone"
              {...field('g1phone')}
              placeholder="+1234567890"
            />
            <InputField
              label="Guardian 2 – Relation"
              {...field('g1relation')}
              placeholder="Father / Mother…"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
          <button className="btn-secondary" onClick={closeModal} disabled={saving}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : modal === 'add' ? 'Add Student' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      {/* ── Delete confirm ─────────────────────────────────────────────────── */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Student</h3>
            <p className="text-sm text-gray-600 mb-6">
              Delete <strong>{deleting.fullName}</strong> ({deleting.admissionNo})? The record will
              be soft-deleted and can be restored later.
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
