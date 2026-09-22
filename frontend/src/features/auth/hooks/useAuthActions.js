/**
 * frontend/src/features/auth/hooks/useAuthActions.js
 *
 * Auth actions hook bridging UI components to the Zustand store.
 */

import { useNavigate } from 'react-router-dom';
import useAuthStore from '../../../store/useAuthStore';

export function useAuthActions() {
  const login = useAuthStore((state) => state.login);
  const loginSuperAdmin = useAuthStore((state) => state.loginSuperAdmin);
  const logout = useAuthStore((state) => state.logout);
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const loading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);
  const navigate = useNavigate();

  const handleLogin = async (credentials) => {
    const result = await login(credentials);
    if (result.success) {
      if (result.panel === 'super_admin') {
        navigate('/platform/clients', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    }
    return result;
  };

  return {
    loading,
    error,
    handleLogin,
    login: handleLogin,
    loginSuperAdmin: handleLogin,
    logout,
    user,
    isAuthenticated,
    clearError,
  };
}

export default useAuthActions;
