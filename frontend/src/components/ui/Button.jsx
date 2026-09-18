import React from 'react';

export function Button({
  children,
  className = '',
  variant = 'primary',
  disabled = false,
  loading = false,
  type = 'button',
  ...props
}) {
  const variantClasses = {
    primary: 'primary',
    ghost: 'ghost',
    filter: 'filter',
    danger: 'danger',
    outline: 'outline',
  };

  const selectedClass = variantClasses[variant] || '';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${selectedClass} ${className}`.trim()}
      {...props}
    >
      {loading ? 'Please wait…' : children}
    </button>
  );
}

export default Button;
