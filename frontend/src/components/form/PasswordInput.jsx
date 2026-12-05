/**
 * frontend/src/components/form/PasswordInput.jsx
 *
 * Reusable, accessible password input component with visibility toggle.
 * Strictly adheres to security rules: never logs or exposes the password.
 */

import React, { useState } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';

export function PasswordInput({
  label = 'Password',
  name = 'password',
  value,
  onChange,
  placeholder = '••••••••••••',
  required = false,
  disabled = false,
  error = null,
  helperText = 'Minimum 8 characters',
  autoComplete = 'current-password',
  className = '',
  style = {},
  ...rest
}) {
  const [showPassword, setShowPassword] = useState(false);
  const inputId = `form-password-${name}`;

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
          <Lock size={18} />
        </span>

        <input
          id={inputId}
          name={name}
          type={showPassword ? 'text' : 'password'}
          value={value ?? ''}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          autoComplete={autoComplete}
          style={{
            width: '100%',
            height: '46px',
            borderRadius: '10px',
            border: `1.5px solid ${error ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
            padding: '0 44px 0 42px',
            fontSize: '14.5px',
            color: 'var(--pa-text-1, #0f172a)',
            background: disabled ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
            cursor: disabled ? 'not-allowed' : 'text',
            outline: 'none',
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

        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          disabled={disabled}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          tabIndex={-1}
          style={{
            position: 'absolute',
            right: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            cursor: disabled ? 'not-allowed' : 'pointer',
            color: 'var(--pa-text-3, #64748b)',
            display: 'flex',
            alignItems: 'center',
            padding: '4px',
            borderRadius: '6px',
            transition: 'color 0.15s ease',
          }}
          onMouseEnter={(e) => {
            if (!disabled) e.currentTarget.style.color = '#0f172a';
          }}
          onMouseLeave={(e) => {
            if (!disabled) e.currentTarget.style.color = '#64748b';
          }}
        >
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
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

export default PasswordInput;
