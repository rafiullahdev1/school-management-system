/**
 * /students/import
 *
 * CSV bulk-import UI for students.
 * Uploads a CSV file to POST /api/students/import and shows results.
 *
 * Access: SUPER_ADMIN | SCHOOL_ADMIN | RECEPTION
 */

import { useState, useRef } from 'react';
import { withAuthPage } from '@/lib/gsspAuth';
import apiClient from '@/lib/apiClient';

// ─── Sample CSV content ───────────────────────────────────────────────────────

const SAMPLE_HEADERS =
  'admissionNo,fullName,dob,gender,academicYear,class,section,address,city,status,guardianName,guardianPhone,guardianRelation';
const SAMPLE_ROW =
  '2024-001,John Smith,2010-05-15,MALE,2024-2025,Grade 1,A,123 Main St,Springfield,ACTIVE,Jane Smith,+1234567890,Mother';

function downloadSample() {
  const csv = `${SAMPLE_HEADERS}\n${SAMPLE_ROW}\n`;
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'students-import-sample.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function StudentsImportPage() {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // { total, created, skipped, errors }
  const [error, setError] = useState('');

  const handleFile = (f) => {
    if (!f) return;
    if (!f.name.endsWith('.csv')) {
      setError('Please select a CSV file (.csv)');
      return;
    }
    setFile(f);
    setError('');
    setResult(null);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    handleFile(f);
  };

  const upload = async () => {
    if (!file) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await apiClient.post('/students/import', fd);
      setResult(data.data);
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <a href="/students" className="text-sm text-gray-400 hover:text-gray-600">
          ← Students
        </a>
        <span className="text-gray-300">/</span>
        <h1 className="text-2xl font-bold text-gray-900">Import Students via CSV</h1>
      </div>

      {/* Format guide */}
      <div className="card mb-6">
        <div className="flex items-start justify-between mb-3">
          <h2 className="font-semibold text-gray-800">CSV Format</h2>
          <button className="btn-secondary text-xs py-1.5" onClick={downloadSample}>
            ↓ Download Sample
          </button>
        </div>
        <div className="text-sm text-gray-600 space-y-2">
          <p>
            <span className="font-medium text-gray-800">Required columns:</span>{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">admissionNo</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">fullName</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">dob</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">gender</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">academicYear</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">class</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">section</code>
          </p>
          <p>
            <span className="font-medium text-gray-800">Optional:</span>{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">address</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">city</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">status</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">guardianName</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">guardianPhone</code>,{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">guardianRelation</code>
          </p>
          <p>
            <span className="font-medium text-gray-800">Date format:</span> YYYY-MM-DD or DD/MM/YYYY
          </p>
          <p>
            <span className="font-medium text-gray-800">Gender:</span> MALE / FEMALE / OTHER (or M /
            F / O)
          </p>
          <p>
            <span className="font-medium text-gray-800">Max rows:</span> 2,000 per file
            &nbsp;·&nbsp; <span className="font-medium text-gray-800">Max size:</span> 10 MB
          </p>
          <p className="text-xs text-gray-400">
            Column names are case-insensitive. Spaces and underscores are ignored. Academic year,
            class, and section must exactly match names already in your school.
          </p>
        </div>
      </div>

      {/* Drop zone */}
      <div
        className={`card mb-4 border-2 border-dashed transition-colors flex flex-col items-center justify-center py-12 cursor-pointer ${
          dragging ? 'border-primary-400 bg-primary-50' : 'border-gray-200 hover:border-gray-300'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => fileRef.current?.click()}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={(e) => handleFile(e.target.files[0])}
        />
        {file ? (
          <>
            <div className="h-12 w-12 rounded-xl bg-green-100 flex items-center justify-center mb-3">
              <CheckIcon className="h-6 w-6 text-green-600" />
            </div>
            <p className="font-medium text-gray-800">{file.name}</p>
            <p className="text-sm text-gray-400 mt-1">
              {(file.size / 1024).toFixed(1)} KB — click to change
            </p>
          </>
        ) : (
          <>
            <div className="h-12 w-12 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
              <UploadIcon className="h-6 w-6 text-gray-400" />
            </div>
            <p className="font-medium text-gray-700">Drag &amp; drop a CSV file here</p>
            <p className="text-sm text-gray-400 mt-1">or click to browse</p>
          </>
        )}
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3 mb-8">
        <a href="/students" className="btn-secondary">
          Cancel
        </a>
        <button className="btn-primary" onClick={upload} disabled={!file || loading}>
          {loading ? 'Importing…' : 'Import Students'}
        </button>
      </div>

      {/* Results */}
      {result && (
        <div className="space-y-4">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total rows', value: result.total, color: 'text-gray-700' },
              { label: 'Created', value: result.created, color: 'text-green-600' },
              { label: 'Skipped', value: result.skipped, color: 'text-yellow-600' },
              { label: 'Errors', value: result.errors?.length ?? 0, color: 'text-red-600' },
            ].map((s) => (
              <div key={s.label} className="card text-center py-4">
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-gray-400 mt-1">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Success banner */}
          {result.errors?.length === 0 && (
            <div className="card bg-green-50 border-green-200 flex items-center gap-3">
              <CheckIcon className="h-5 w-5 text-green-600 shrink-0" />
              <p className="text-sm text-green-800 font-medium">
                Import complete — {result.created} student{result.created !== 1 ? 's' : ''} added
                successfully.
              </p>
            </div>
          )}

          {/* Error table */}
          {result.errors?.length > 0 && (
            <div className="card p-0 overflow-hidden">
              <div className="px-4 py-3 bg-red-50 border-b border-red-100">
                <p className="text-sm font-semibold text-red-800">
                  {result.errors.length} row error{result.errors.length !== 1 ? 's' : ''}
                </p>
              </div>
              <table className="min-w-full divide-y divide-gray-100 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold text-gray-500 w-20">Row</th>
                    <th className="px-4 py-2 text-left font-semibold text-gray-500">Error</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-50">
                  {result.errors.map((e, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2 text-gray-400 font-mono">{e.row}</td>
                      <td className="px-4 py-2 text-red-700">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function UploadIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
      />
    </svg>
  );
}

function CheckIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
    </svg>
  );
}

export const getServerSideProps = withAuthPage({
  roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'RECEPTION'],
})();
