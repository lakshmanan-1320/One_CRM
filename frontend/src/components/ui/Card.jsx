import React from 'react';

export function Card({ children, className = '', title, subtitle, headerAction, ...props }) {
  return (
    <div className={`card ${className}`.trim()} {...props}>
      {(title || headerAction) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <span>{subtitle}</span>}
          </div>
          {headerAction && <div>{headerAction}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export default Card;
