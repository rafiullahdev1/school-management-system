/**
 * ModulePlaceholder
 *
 * Shown for modules that are authenticated and routed but not yet fully
 * implemented on the frontend. Displays the module name, description,
 * and a friendly "coming soon" banner.
 */
export default function ModulePlaceholder({ title, description }) {
  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {description && <p className="text-gray-500 text-sm mt-1">{description}</p>}
      </div>

      {/* Coming-soon card */}
      <div className="card flex flex-col items-center justify-center py-16 text-center">
        <div className="h-14 w-14 rounded-2xl bg-primary-50 flex items-center justify-center mb-4">
          <ConstructionIcon className="h-7 w-7 text-primary-500" />
        </div>
        <h2 className="text-lg font-semibold text-gray-800 mb-1">Coming Soon</h2>
        <p className="text-sm text-gray-400 max-w-sm">
          This section is under active development. The API endpoints are ready — the UI will be
          available in an upcoming release.
        </p>
        <div className="mt-6 flex items-center gap-2 text-xs text-gray-300">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-400" />
          API: online
        </div>
      </div>
    </div>
  );
}

function ConstructionIcon(p) {
  return (
    <svg {...p} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z"
      />
    </svg>
  );
}
