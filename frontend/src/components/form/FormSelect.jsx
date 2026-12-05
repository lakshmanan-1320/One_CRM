/**
 * frontend/src/components/form/FormSelect.jsx
 *
 * Reusable accessible select dropdown component.
 * Handles array of string options or { value, label } objects.
 */

import React from 'react';
import { ChevronDown } from 'lucide-react';

export function FormSelect({
  label,
  name,
  value,
  onChange,
  options = [],
  placeholder = 'Select an option...',
  required = false,
  disabled = false,
  error = null,
  helperText = null,
  className = '',
  style = {},
  selectStyle = {},
  ...rest
}) {
  const selectId = `form-select-${name}`;

  return (
    <div className={`form-group ${className}`} style={{ marginBottom: '18px', ...style }}>
      {label && (
        <label
          htmlFor={selectId}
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
        <select
          id={selectId}
          name={name}
          value={value ?? ''}
          onChange={onChange}
          required={required}
          disabled={disabled}
          style={{
            width: '100%',
            height: '46px',
            borderRadius: '10px',
            border: `1.5px solid ${error ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
            padding: '0 40px 0 14px',
            fontSize: '14.5px',
            color: value ? 'var(--pa-text-1, #0f172a)' : 'var(--pa-text-4, #94a3b8)',
            background: disabled ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
            cursor: disabled ? 'not-allowed' : 'pointer',
            outline: 'none',
            appearance: 'none',
            WebkitAppearance: 'none',
            MozAppearance: 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            boxShadow: error ? '0 0 0 3px rgba(239, 68, 68, 0.1)' : 'none',
            ...selectStyle,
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
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt, idx) => {
            const optVal = typeof opt === 'object' && opt !== null ? opt.value : opt;
            const optLabel = typeof opt === 'object' && opt !== null ? opt.label : opt;
            return (
              <option key={optVal || idx} value={optVal}>
                {optLabel}
              </option>
            );
          })}
        </select>

        <span
          style={{
            position: 'absolute',
            right: '14px',
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
            color: 'var(--pa-text-3, #64748b)',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <ChevronDown size={18} />
        </span>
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

export default FormSelect;
