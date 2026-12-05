import React from 'react';
import { BarChart3 } from 'lucide-react';
import CampaignPerformancePanel from '../features/mail/CampaignPerformancePanel';
import { PageHeader } from '../components/ui/PageHeader';

export default function CampaignReportsPage() {
  return <div className="ui-page">
    <PageHeader
      crumbs={['Reports', 'Campaigns']}
      title="Campaign Reports"
      subtitle="Review and export Email and WhatsApp campaign results for your workspace."
      icon={BarChart3}
    />
    <CampaignPerformancePanel title="Campaign Report" report />
  </div>;
}
