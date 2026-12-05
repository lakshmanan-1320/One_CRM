/**
 * frontend/src/components/form/FormTextarea.jsx
 *
 * Reusable multi-line textarea component for addresses, notes, and descriptions.
 */

import React from 'react';

export function FormTextarea({
  label,
  name,
  value,
  onChange,
  placeholder,
  required = false,
  disabled = false,
  error = null,
  helperText = null,
  rows = 3,
  className = '',
  style = {},
  ...rest
}) {
  const textareaId = `form-textarea-${name}`;

  return (
    <div className={`form-group ${className}`} style={{ marginBottom: '18px', ...style }}>
      {label && (
        <label
          htmlFor={textareaId}
          style={{
            display: 'block',
            fontSize: '14px',
            fontWeight: '700',
            color: 'var(--pa-text-1, #1e293b)',
            marginBottom: '6px',
            letterSpacing: '-0.01em',
          }}
        >
          {label}
          {required && (
            <span style={{ color: 'var(--pa-bad, #ef4444)', marginLeft: '4px' }} title="Required field">
              *
            </span>
          )}
        </label>
      )}

      <textarea
        id={textareaId}
        name={name}
        value={value ?? ''}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        rows={rows}
        style={{
          width: '100%',
          borderRadius: '10px',
          border: `1.5px solid ${error ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
          padding: '12px 14px',
          fontSize: '14.5px',
          fontFamily: 'inherit',
          color: 'var(--pa-text-1, #0f172a)',
          background: disabled ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
          cursor: disabled ? 'not-allowed' : 'text',
          outline: 'none',
          resize: 'vertical',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          boxShadow: error ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none',
        }}
        onFocus={(e) => {
          if (!error && !disabled) {
            e.target.style.borderColor = 'var(--accent, #f26b38)';
            e.target.style.boxShadow = '0 0 0 3px rgba(242, 107, 56, 0.15)';
          }
        }}
        onBlur={(e) => {
          if (!error) {
            e.target.style.borderColor = '#cbd5e1';
            e.target.style.boxShadow = 'none';
          }
        }}
        {...rest}
      />

      {error ? (
        <span
          role="alert"
          style={{
            display: 'block',
            color: 'var(--pa-bad, #ef4444)',
            fontSize: '12.5px',
            fontWeight: '600',
            marginTop: '5px',
            letterSpacing: '-0.01em',
          }}
        >
          {error}
        </span>
      ) : helperText ? (
        <span
          style={{
            display: 'block',
            color: 'var(--pa-text-3, #64748b)',
            fontSize: '12px',
            marginTop: '5px',
          }}
        >
          {helperText}
        </span>
      ) : null}
    </div>
  );
}

export default FormTextarea;
