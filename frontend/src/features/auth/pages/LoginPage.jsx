import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthActions } from '../hooks/useAuthActions';

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const { loading, error, handleLogin, isAuthenticated } = useAuthActions();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = (e) => {
    e.preventDefault();
    handleLogin(form);
  };

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="brand">
          <span className="logo">O</span>
          <b>One CRM</b>
        </div>
        <div className="hero-copy">
          <span className="eyebrow">MULTI-TENANT CRM PLATFORM</span>
          <h1>One workspace for every team.</h1>
          <p>
            Manage leads, customers, deals, activities and industry workflows from
            one secure CRM.
          </p>
          <div className="mini-stats">
            <span>
              <b>4</b> panels
            </span>
            <span>
              <b>3+</b> industries
            </span>
            <span>
              <b>∞</b> roles
            </span>
          </div>
        </div>
      </div>
      <form className="login-card" onSubmit={handleSubmit}>
        <div>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to One CRM</h2>
          <p className="muted">
            Your role automatically determines your workspace.
          </p>
        </div>
        <label>
          Email
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
            required
            autoComplete="email"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
            required
            autoComplete="current-password"
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="primary wide" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="login-note">
          Super Admin · Client Admin · Manager · Employee
        </div>
      </form>
    </div>
  );
}

export default LoginPage;
