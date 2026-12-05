/**
 * frontend/src/components/form/FormError.jsx
 *
 * Alert banner for rendering server-side API or form-level error messages.
 */

import React from 'react';
import { AlertCircle, X } from 'lucide-react';

export function FormError({
  message,
  code = null,
  onDismiss = null,
  className = '',
  style = {},
}) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`form-error-banner ${className}`}
      style={{
        background: 'var(--pa-bad-bg, #fef2f2)',
        border: '1.5px solid var(--pa-bad-line, #fecaca)',
        borderRadius: '12px',
        padding: '14px 18px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        marginBottom: '24px',
        color: 'var(--pa-bad, #991b1b)',
        boxShadow: '0 2px 6px rgba(239, 68, 68, 0.05)',
        ...style,
      }}
    >
      <AlertCircle size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: '2px' }} />

      <div style={{ flex: 1, fontSize: '14px', lineHeight: 1.5 }}>
        <div style={{ fontWeight: '700' }}>{message}</div>
        {code && (
          <div style={{ fontSize: '11.5px', color: 'var(--pa-bad, #b91c1c)', marginTop: '2px', fontWeight: '500' }}>
            Code: {code}
          </div>
        )}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--pa-bad, #b91c1c)',
            cursor: 'pointer',
            padding: '2px',
            display: 'flex',
            alignItems: 'center',
            borderRadius: '4px',
          }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export default FormError;
