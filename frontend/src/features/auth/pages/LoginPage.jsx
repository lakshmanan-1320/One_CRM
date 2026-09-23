/**
 * frontend/src/features/auth/pages/LoginPage.jsx
 *
 * Unified Login Page for the CRM Platform.
 * Features the brand presentation on the left and the reusable LoginForm on the right.
 */

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoginForm } from '../components/LoginForm';
import useAuthStore from '../../../store/useAuthStore';

export function LoginPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);
  const panel = useAuthStore((state) => state.panel);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isCheckingAuth && isAuthenticated) {
      const destination = panel === 'super_admin' ? '/platform' : '/dashboard';
      navigate(destination, { replace: true });
    }
  }, [isAuthenticated, isCheckingAuth, panel, navigate]);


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

      {/* Common Reusable Login Form */}
      <LoginForm />
    </div>
  );
}

export default LoginPage;
