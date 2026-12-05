import React, { useEffect } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

/**
 * Accessible confirmation modal. The caller owns the pending action: nothing
 * is applied until `onConfirm` runs, and the dialog stays open (with
 * `loading`) until the caller closes it after the backend responds.
 */
export default function ConfirmDialog({
  open,
  title = 'Are you sure?',
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'warning',
  loading = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !loading) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const accent = tone === 'danger' ? '#dc2626' : '#f26b38';

  return (
    <div
      role="presentation"
      onClick={() => !loading && onCancel?.()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 16 }}
    >
      <style>{'@keyframes confirm-dialog-spin { to { transform: rotate(360deg); } } .confirm-dialog-spin { animation: confirm-dialog-spin 1s linear infinite; }'}</style>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(event) => event.stopPropagation()}
        style={{ background: 'var(--pa-surface-1, #ffffff)', borderRadius: 12, width: '100%', maxWidth: 520, maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)', padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: tone === 'danger' ? 'var(--pa-bad-bg, #fef2f2)' : 'var(--pa-accent-tint, #fff7ed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <AlertTriangle size={18} color={accent} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 id="confirm-dialog-title" style={{ margin: '4px 0 8px', fontSize: 16, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
              {title}
            </h3>
            <div style={{ fontSize: 13.5, color: 'var(--pa-text-2, #334155)', lineHeight: 1.5 }}>{children}</div>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={loading}
            onClick={onCancel}
            style={{ border: 'none', background: 'transparent', cursor: loading ? 'default' : 'pointer', color: 'var(--pa-text-4, #94a3b8)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid var(--pa-line-3, #cbd5e1)', background: 'var(--pa-surface-1, #ffffff)', color: 'var(--pa-text-2, #334155)', fontWeight: 600, fontSize: 13.5, cursor: loading ? 'default' : 'pointer' }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading || confirmDisabled}
            onClick={onConfirm}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, border: 'none', background: loading || confirmDisabled ? 'var(--pa-fill-3, #cbd5e1)' : accent, color: '#ffffff', fontWeight: 700, fontSize: 13.5, cursor: loading || confirmDisabled ? 'not-allowed' : 'pointer' }}
          >
            {loading && <Loader2 size={14} className="confirm-dialog-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
