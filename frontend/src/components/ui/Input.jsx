import React from 'react';

export function Input({
  label,
  error,
  type = 'text',
  className = '',
  id,
  required = false,
  ...props
}) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <label htmlFor={inputId} className="block text-sm font-medium text-gray-700">
      {label && (
        <span className="block mb-1">
          {label} {required && <span className="text-red-500">*</span>}
        </span>
      )}
      <input
        id={inputId}
        type={type}
        required={required}
        className={`w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-primary ${error ? 'border-red-500' : ''} ${className}`.trim()}
        {...props}
      />
      {error && <span className="block mt-1 text-xs text-red-500">{error}</span>}
    </label>
  );
}

export default Input;
