/**
 * frontend/src/features/clients/components/CreateClientSummary.jsx
 *
 * Post-creation success summary screen.
 * Displays provisioned tenant metadata and administrator email.
 * Strictly adheres to security rules: never logs or exposes the password.
 */

import React from 'react';
import { CheckCircle2, Building2, Globe, Mail, ShieldCheck, ArrowRight, PlusCircle } from 'lucide-react';

export function CreateClientSummary({
  clientData,
  onCreateAnother,
  onNavigateToList,
}) {
  if (!clientData) return null;

  const {
    tenant_id,
    company_name,
    domain,
    tenant_status,
    admin,
  } = clientData;

  return (
    <div
      className="create-client-summary"
      style={{
        background: 'var(--pa-surface-1, #ffffff)',
        borderRadius: '18px',
        padding: '36px 40px',
        border: '1px solid var(--pa-ok-line, #bbf7d0)',
        boxShadow: '0 4px 24px rgba(22, 101, 52, 0.06)',
        animation: 'fadeIn 0.25s ease',
      }}
    >
      {/* Header Banner */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '18px', marginBottom: '28px' }}>
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: '16px',
            background: 'var(--pa-ok-bg, #dcfce7)',
            color: 'var(--pa-ok, #16a34a)',
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
          }}
        >
          <CheckCircle2 size={30} />
        </div>
        <div>
          <span
            style={{
              fontSize: '12px',
              fontWeight: '800',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--pa-ok, #16a34a)',
              display: 'block',
              marginBottom: '4px',
            }}
          >
            Provisioning Complete
          </span>
          <h2 style={{ fontSize: '24px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', margin: '0 0 6px', letterSpacing: '-0.02em' }}>
            Client created successfully.
          </h2>
          <p style={{ fontSize: '14.5px', color: 'var(--pa-text-3, #64748b)', margin: 0, lineHeight: 1.5 }}>
            Client organization workspace provisioned and Client Admin credentials initialized.
          </p>
        </div>
      </div>

      {/* Grid of Provisioned Details */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          background: 'var(--pa-fill-1, #f8fafc)',
          borderRadius: '14px',
          padding: '22px',
          border: '1px solid var(--pa-line-2, #e2e8f0)',
          marginBottom: '32px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: '600', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>
            <Building2 size={15} />
            <span>Company Name</span>
          </div>
          <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
            {company_name || '—'}
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: '600', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>
            <Globe size={15} />
            <span>Workspace Domain</span>
          </div>
          <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--pa-accent-fg, #2563eb)' }}>
            {domain || '—'}
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: '600', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>
            <Mail size={15} />
            <span>Client Admin Email</span>
          </div>
          <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
            {admin?.email || '—'}
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: '600', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>
            <ShieldCheck size={15} />
            <span>Status</span>
          </div>
          <div>
            <span
              style={{
                display: 'inline-block',
                background: 'var(--pa-ok-bg, #dcfce7)',
                color: 'var(--pa-ok, #15803d)',
                fontSize: '12.5px',
                fontWeight: '800',
                padding: '4px 12px',
                borderRadius: '12px',
                border: '1px solid var(--pa-ok-line, #bbf7d0)',
              }}
            >
              {tenant_status || 'ACTIVE'}
            </span>
          </div>
        </div>

        <div style={{ gridColumn: '1 / -1', paddingTop: '10px', borderTop: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ fontSize: '12.5px', color: 'var(--pa-text-3, #64748b)' }}>
            Tenant ID: <code style={{ background: 'var(--pa-fill-3, #e2e8f0)', padding: '2px 8px', borderRadius: '6px', fontSize: '12px', color: 'var(--pa-text-1, #1e293b)' }}>{tenant_id}</code>
          </span>
          <span style={{ fontSize: '12.5px', color: 'var(--pa-text-3, #64748b)' }}>
            Admin Name: <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{admin?.first_name} {admin?.last_name || ''}</strong>
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={onCreateAnother}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 22px',
            borderRadius: '10px',
            fontSize: '14.5px',
            fontWeight: '700',
            background: 'var(--pa-fill-2, #f1f5f9)',
            border: '1px solid var(--pa-line-3, #cbd5e1)',
            color: 'var(--pa-text-2, #334155)',
            cursor: 'pointer',
            transition: 'background 0.15s ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = '#e2e8f0'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = '#f1f5f9'; }}
        >
          <PlusCircle size={17} />
          <span>Create Another Client</span>
        </button>

        {onNavigateToList && (
          <button
            type="button"
            onClick={onNavigateToList}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 26px',
              borderRadius: '10px',
              fontSize: '14.5px',
              fontWeight: '800',
              background: 'var(--accent, #f26b38)',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(242, 107, 56, 0.25)',
              transition: 'opacity 0.15s ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.9'; }}
            onMouseLeave={(e) => { e.currentTarget.style.opacity = '1'; }}
          >
            <span>View All Clients</span>
            <ArrowRight size={17} />
          </button>
        )}
      </div>
    </div>
  );
}

export default CreateClientSummary;
