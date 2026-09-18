import React from 'react';
import { useNavigate } from 'react-router-dom';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-8">
      <div className="text-6xl font-extrabold text-accent mb-4">404</div>
      <h1 className="text-2xl font-bold text-gray-800 mb-2">Page Not Found</h1>
      <p className="text-gray-500 mb-6 max-w-md">
        The workspace route you are trying to access doesn't exist or may have been moved.
      </p>
      <button className="primary" onClick={() => navigate('/dashboard')}>
        Return to Dashboard
      </button>
    </div>
  );
}

export default NotFoundPage;
