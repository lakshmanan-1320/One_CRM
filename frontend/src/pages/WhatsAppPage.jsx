import React from 'react';
import { MessageCircle } from 'lucide-react';

export default function WhatsAppPage({ panel = 'workspace' }) {
  const isPlatform = panel === 'platform';

  return (
    <section style={{ display: 'grid', gap: 18 }}>
      <header className="card" style={{ padding: 22 }}>
        <span className="eyebrow">COMMUNICATION</span>
        <h1 style={{ margin: '5px 0 8px' }}>WhatsApp</h1>
        <p className="muted" style={{ margin: 0 }}>
          {isPlatform
            ? 'Manage WhatsApp availability and setup for client workspaces.'
            : 'WhatsApp conversations with your leads will appear here.'}
        </p>
      </header>
      <div className="card" style={{ padding: 28, display: 'grid', justifyItems: 'center', gap: 10, textAlign: 'center' }}>
        <MessageCircle size={30} aria-hidden="true" />
        <strong>WhatsApp is not configured yet</strong>
        <span className="muted" style={{ maxWidth: 520 }}>
          {isPlatform
            ? 'WhatsApp provider setup is required before workspaces can connect an account.'
            : 'Ask your Super Admin to configure and enable WhatsApp for this workspace.'}
        </span>
      </div>
    </section>
  );
}
