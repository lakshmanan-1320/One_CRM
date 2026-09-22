import React from 'react';
import { Outlet } from 'react-router-dom';

export function AuthLayout() {
  return (
    <div className="min-h-screen w-full m-0 p-0 overflow-x-hidden">
      <Outlet />
    </div>
  );
}

export default AuthLayout;
