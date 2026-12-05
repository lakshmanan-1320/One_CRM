/**
 * frontend/src/features/auth/components/LoginForm.jsx
 *
 * Common, reusable authentication login form for the Unified CRM platform.
 * Supports email/password credentials, show/hide password toggle,
 * input validation, loading states, and error feedback.
 */

import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, AlertCircle, Mail, Lock } from 'lucide-react';
import { useAuthActions } from '../hooks/useAuthActions';

export function LoginForm({
  title = 'Sign in to One CRM',
  subtitle = 'Enter your credentials to access your workspace.',
  onSubmit,
}) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});

  const { loading, error, handleLogin, clearError } = useAuthActions();

  const validate = () => {
    const errs = {};
    if (!form.email.trim()) {
      errs.email = 'Email address is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Please enter a valid email address';
    }

    if (!form.password) {
      errs.password = 'Password is required';
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (clearError) clearError();

    if (!validate()) return;

    if (onSubmit) {
      await onSubmit(form);
    } else {
      await handleLogin(form);
    }
  };

  return (
    <form className="login-card" onSubmit={handleSubmit} noValidate>
      <div className="login-form-inner">
        <div>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>

        {error && (
          <div className="error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <label>
          Email Address
          <div style={{ position: 'relative', marginTop: '7px' }}>
            <input
              type="email"
              value={form.email}
              onChange={(e) => {
                setForm({ ...form, email: e.target.value });
                if (validationErrors.email) {
                  setValidationErrors((prev) => ({ ...prev, email: null }));
                }
              }}
              placeholder="you@company.com"
              disabled={loading}
              autoComplete="email"
              style={{
                marginTop: 0,
                paddingRight: '36px',
                borderColor: validationErrors.email ? 'var(--pa-bad-line, #ef4444)' : undefined,
              }}
            />
            <span
              style={{
                position: 'absolute',
                right: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--pa-text-4, #94a3b8)',
                display: 'flex',
                alignItems: 'center',
                pointerEvents: 'none',
              }}
            >
              <Mail size={16} />
            </span>
          </div>
          {validationErrors.email && (
            <span style={{ color: 'var(--pa-bad, #ef4444)', fontSize: '11px', display: 'block', marginTop: '4px' }}>
              {validationErrors.email}
            </span>
          )}
        </label>

        <label>
          Password
          <div style={{ position: 'relative', marginTop: '7px' }}>
            <input
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => {
                setForm({ ...form, password: e.target.value });
                if (validationErrors.password) {
                  setValidationErrors((prev) => ({ ...prev, password: null }));
                }
              }}
              placeholder="••••••••••••"
              disabled={loading}
              autoComplete="current-password"
              style={{
                marginTop: 0,
                paddingRight: '36px',
                borderColor: validationErrors.password ? 'var(--pa-bad-line, #ef4444)' : undefined,
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              tabIndex={-1}
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--pa-text-4, #94a3b8)',
                display: 'flex',
                alignItems: 'center',
                padding: '4px',
              }}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {validationErrors.password && (
            <span style={{ color: 'var(--pa-bad, #ef4444)', fontSize: '11px', display: 'block', marginTop: '4px' }}>
              {validationErrors.password}
            </span>
          )}
        </label>

        <button
          type="submit"
          className="primary wide"
          disabled={loading}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Signing in…</span>
            </>
          ) : (
            'Sign in'
          )}
        </button>

        <div className="login-note" style={{ marginTop: '24px' }}>
          Super Admin · Client Admin · Manager · Employee
        </div>
      </div>
    </form>
  );
}

export default LoginForm;
