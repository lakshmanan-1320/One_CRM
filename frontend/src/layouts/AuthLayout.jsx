import React from 'react';
import { Outlet } from 'react-router-dom';

export function AuthLayout() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50">
      <Outlet />
    </div>
  );
}

export default AuthLayout;
