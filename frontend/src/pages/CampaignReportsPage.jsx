import React from 'react';
import CampaignPerformancePanel from '../features/mail/CampaignPerformancePanel';

export default function CampaignReportsPage() {
  return <main style={{display:'grid',gap:16,padding:20}}>
    <header className="card" style={{padding:22}}><span className="eyebrow">REPORTS</span><h1 style={{margin:'5px 0 8px'}}>Campaign Reports</h1><p className="muted" style={{margin:0}}>Review and export Email and WhatsApp campaign results for your workspace.</p></header>
    <CampaignPerformancePanel title="Campaign Report" report/>
  </main>;
}
