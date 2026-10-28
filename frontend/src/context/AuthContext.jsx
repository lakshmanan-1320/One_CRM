import React, { createContext, useState, useEffect, useCallback } from 'react';
import { isTokenValid } from '../utils/helpers';
import { authApi } from '../features/auth/services/auth.api';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => {
    if (!isTokenValid()) {
      localStorage.removeItem('crm_session');
      localStorage.removeItem('crm_access_token');
      return null;
    }
    return JSON.parse(localStorage.getItem('crm_session') || 'null');
  });

  const [me, setMe] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // Logout handler
  const logout = useCallback(() => {
    authApi.logout();
    setAuth(null);
    setMe(null);
  }, []);

  // Hydrate session & verify token validity on initial mount
  useEffect(() => {
    async function initAuth() {
      if (!isTokenValid()) {
        logout();
        setIsCheckingAuth(false);
        return;
      }

      try {
        const meData = await authApi.getMe();
        setMe(meData);
      } catch (err) {
        console.warn('Session verification failed on mount:', err);
        logout();
      } finally {
        setIsCheckingAuth(false);
      }
    }

    initAuth();
  }, [logout]);

  // Login handler
  const login = async (credentials) => {
    const data = await authApi.login(credentials);
    localStorage.setItem('crm_access_token', data.accessToken);
    localStorage.setItem('crm_session', JSON.stringify(data));
    setAuth(data);

    try {
      const meData = await authApi.getMe();
      setMe(meData);
    } catch (err) {
      console.warn('Failed to fetch /panel/me after login:', err);
    }

    return data;
  };

  // Derived state
  const isAuthenticated = Boolean(auth && (isTokenValid() || localStorage.getItem('crm_access_token')));
  const user = me?.user || auth?.user || null;
  const tenant = auth?.tenant || null;
  const isSuperAdmin = user?.role === 'super_admin';
  const panel = me?.panel || auth?.panel || (isSuperAdmin ? 'super_admin' : 'employee');
  const navigation = me?.navigation || [];
  const enabledFeatures = me?.enabledFeatures || [];
  const permissions = me?.permissions || auth?.permissions || [];

  const panelTitle =
    isSuperAdmin
      ? 'Super Admin'
      : panel === 'client_admin'
        ? 'Client Admin'
        : panel === 'platform_user' || user?.type === 'platform' || (!user?.tenant_id && user)
          ? 'Platform Portal'
          : panel ? panel[0].toUpperCase() + panel.slice(1) : 'Workspace';

  const value = {
    auth,
    me,
    user,
    tenant,
    panel,
    panelTitle,
    isSuperAdmin,
    navigation,
    enabledFeatures,
    permissions,
    isAuthenticated,
    isCheckingAuth,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthContext;
