import React from 'react';

export function Loader({ fullScreen = false, message = 'Loading workspace…' }) {
  const content = (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <div className="w-10 h-10 border-4 border-gray-200 border-t-accent rounded-full animate-spin mb-4" />
      {message && <p className="text-sm font-medium text-gray-500">{message}</p>}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="ui-boot-loader fixed inset-0 z-50 flex items-center justify-center bg-white bg-opacity-90">
        {content}
      </div>
    );
  }

  return content;
}

export default Loader;
