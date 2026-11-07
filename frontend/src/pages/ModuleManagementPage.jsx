/**
 * frontend/src/pages/ModuleManagementPage.jsx
 *
 * Super Admin Module Management Page:
 * - Module Library: master catalogue of all platform capabilities
 * - Module Assignment: assign capabilities to individual client workspaces
 */

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, Sliders } from 'lucide-react';
import ModuleLibraryTab from './platform/modules/ModuleLibraryTab';
import ModuleAssignmentTab from './platform/modules/ModuleAssignmentTab';
import IntegrationsMatrixTab from './platform/integrations/IntegrationsMatrixTab';
import { Layers } from 'lucide-react';
import './platform/modules/ModuleManagement.css';

export default function ModuleManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'assignment' ? 'assignment' : 'library';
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
          <h1>
            {currentTab === 'library' ? 'Module Library' : currentTab === 'integrations-matrix' ? 'Lead Integrations Matrix' : 'Module Assignment'}
          </h1>
          <p>
            {currentTab === 'library'
              ? "Manage the platform's available CRM modules and features."
              : 'Assign platform capabilities and feature entitlements to client workspaces.'}
          </p>
        </div>

        {/* Segmented Tab Navigation */}
        <div className="module-segmented-nav">
          <button
            type="button"
            className={`module-segmented-tab ${currentTab === 'library' ? 'active' : ''}`}
            onClick={() => handleTabChange('library')}
          >
            <Boxes size={16} />
            <span>Module Library</span>
          </button>

          <button
            type="button"
            className={`module-segmented-tab ${currentTab === 'assignment' ? 'active' : ''}`}
            onClick={() => handleTabChange('assignment')}
          >
            <Sliders size={16} />
            <span>Module Assignment</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {currentTab === 'library' ? (
        <ModuleLibraryTab />
      ) : (
        <ModuleAssignmentTab initialTenantId={initialTenantId} />
      )}
    </div>
  );
}