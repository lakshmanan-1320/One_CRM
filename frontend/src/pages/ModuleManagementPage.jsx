/**
 * frontend/src/pages/ModuleManagementPage.jsx
 *
 * Super Admin Module Management Page:
 * - Module Library: master catalogue of all platform capabilities
 * - Module Assignment: assign capabilities to individual client workspaces
 * - Lead Integrations Matrix: configure webhook providers and channel routing across clients
 * - Catalogue Defaults: each industry's starting Products & Services setup
 */

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, Package, Sliders, Layers } from 'lucide-react';
import ModuleLibraryTab from './platform/modules/ModuleLibraryTab';
import ModuleAssignmentTab from './platform/modules/ModuleAssignmentTab';
import IntegrationsMatrixTab from './platform/integrations/IntegrationsMatrixTab';
import CatalogDefaultsTab from '../features/catalog/pages/CatalogDefaultsTab';
import './platform/modules/ModuleManagement.css';

const TABS = {
  library: {
    label: 'Module Library',
    icon: Boxes,
    description: "Manage the platform's available CRM modules and features.",
  },
  assignment: {
    label: 'Module Assignment',
    icon: Sliders,
    description: 'Assign platform capabilities and feature entitlements to client workspaces.',
  },
  'integrations-matrix': {
    label: 'Lead Integrations Matrix',
    icon: Layers,
    description: 'Manage and configure lead integration providers, webhooks, and channel routing across clients.',
  },
  catalog: {
    label: 'Catalogue Defaults',
    icon: Package,
    description: 'What each industry starts with in Products & Services: names, fields, billing types, tax rates and categories.',
  },
};

export default function ModuleManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const currentTab = TABS[requested] ? requested : 'library';
  const initialTenantId = searchParams.get('tenantId') || '';

  const handleTabChange = (tabKey) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', tabKey);
    setSearchParams(params);
  };

  return (
    <div className="module-mgmt-container">
      {/* Page Header */}
      <div className="module-header">
        <div className="module-header-title">
          <h1>{TABS[currentTab]?.label || 'Module Management'}</h1>
          <p>{TABS[currentTab]?.description || ''}</p>
        </div>

        {/* Segmented Tab Navigation */}
        <div className="module-segmented-nav">
          {Object.entries(TABS).map(([key, tab]) => {
            const Icon = tab.icon;
            return (
              <button
                key={key}
                type="button"
                className={`module-segmented-tab ${currentTab === key ? 'active' : ''}`}
                onClick={() => handleTabChange(key)}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {currentTab === 'library' && <ModuleLibraryTab />}
      {currentTab === 'assignment' && <ModuleAssignmentTab initialTenantId={initialTenantId} />}
      {currentTab === 'integrations-matrix' && <IntegrationsMatrixTab />}
      {currentTab === 'catalog' && <CatalogDefaultsTab />}
    </div>
  );
}
