/**
 * frontend/src/components/form/FormSection.jsx
 *
 * Visual section container for grouping related form fields.
 * Provides clear typography, optional icon badge, and clean dividing line.
 */

import React from 'react';

export function FormSection({
  title,
  description,
  icon: Icon = null,
  badge = null,
  children,
  className = '',
  style = {},
}) {
  return (
    <section
      className={`form-section ${className}`}
      style={{
        background: 'var(--pa-surface-1, #ffffff)',
        borderRadius: '16px',
        padding: '30px 32px',
        border: '1px solid var(--pa-line-2, #e2e8f0)',
        boxShadow: '0 2px 12px rgba(15, 23, 42, 0.03)',
        marginBottom: '28px',
        ...style,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '16px',
          paddingBottom: '20px',
          marginBottom: '24px',
          borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {Icon && (
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: 'var(--pa-fill-1, #f8fafc)',
                border: '1px solid var(--pa-line-2, #e2e8f0)',
                color: 'var(--accent, #f26b38)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Icon size={22} />
            </div>
          )}
          <div>
            <h2
              style={{
                fontSize: '18px',
                fontWeight: '800',
                color: 'var(--pa-text-1, #0f172a)',
                margin: '0 0 4px',
                letterSpacing: '-0.02em',
              }}
            >
              {title}
            </h2>
            {description && (
              <p style={{ fontSize: '13.5px', color: 'var(--pa-text-3, #64748b)', margin: 0, lineHeight: 1.5 }}>
                {description}
              </p>
            )}
          </div>
        </div>

        {badge && (
          <span
            style={{
              padding: '4px 12px',
              borderRadius: '20px',
              fontSize: '12px',
              fontWeight: '700',
              background: 'var(--pa-fill-2, #f1f5f9)',
              color: 'var(--pa-text-2, #475569)',
              whiteSpace: 'nowrap',
            }}
          >
            {badge}
          </span>
        )}
      </header>

      <div className="form-section-body">{children}</div>
    </section>
  );
}

export default FormSection;
