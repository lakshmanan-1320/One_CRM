/**
 * frontend/src/components/form/FormInput.jsx
 *
 * Universal, accessible text input component for forms.
 * Supports labels, required indicators, helper text, error states, and prefix/suffix icons.
 */

import React from 'react';

export function FormInput({
  label,
  name,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
  disabled = false,
  error = null,
  helperText = null,
  icon: Icon = null,
  maxLength,
  autoComplete,
  className = '',
  style = {},
  inputStyle = {},
  ...rest
}) {
  const inputId = `form-input-${name}`;

  return (
    <div className={`form-group ${className}`} style={{ marginBottom: '18px', ...style }}>
      {label && (
        <label
          htmlFor={inputId}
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

      <div style={{ position: 'relative', width: '100%' }}>
        {Icon && (
          <span
            style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: error ? 'var(--pa-bad, #ef4444)' : 'var(--pa-text-4, #94a3b8)',
              display: 'flex',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          >
            <Icon size={18} />
          </span>
        )}

        <input
          id={inputId}
          name={name}
          type={type}
          value={value ?? ''}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          maxLength={maxLength}
          autoComplete={autoComplete}
          style={{
            width: '100%',
            height: '46px',
            borderRadius: '10px',
            border: `1.5px solid ${error ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
            padding: Icon ? '0 14px 0 42px' : '0 14px',
            fontSize: '14.5px',
            color: 'var(--pa-text-1, #0f172a)',
            background: disabled ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
            cursor: disabled ? 'not-allowed' : 'text',
            outline: 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            boxShadow: error ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none',
            ...inputStyle,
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
      </div>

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

export default FormInput;
