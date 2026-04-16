/**
 * components/ui/Modal.js
 *
 * Reusable modal overlay.
 *
 * Usage:
 *   <Modal open={show} onClose={() => setShow(false)} title="Add Item" size="lg">
 *     ...content...
 *   </Modal>
 *
 * Sizes: sm (max-w-md) | md (max-w-lg, default) | lg (max-w-2xl) | xl (max-w-4xl)
 */

export default function Modal({ open, onClose, title, children, size = 'md' }) {
  if (!open) return null;

  const widths = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 transition-opacity" onClick={onClose} />

      {/* Panel */}
      <div className="relative min-h-screen flex items-center justify-center p-4">
        <div
          className={`relative bg-white rounded-xl shadow-xl w-full ${widths[size] ?? widths.md}`}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100">
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            <button
              onClick={onClose}
              className="h-7 w-7 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors text-xl leading-none"
            >
              ×
            </button>
          </div>

          {/* Body */}
          <div className="px-6 py-5">{children}</div>
        </div>
      </div>
    </div>
  );
}
