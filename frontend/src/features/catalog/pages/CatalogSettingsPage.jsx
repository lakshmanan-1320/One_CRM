/**
 * frontend/src/features/catalog/pages/CatalogSettingsPage.jsx
 *
 * Catalogue settings, all of it the company's own data:
 *   - General: currency, billing types, tax rates, fields for every product
 *   - Product types: Course, Study Material, Hostel... each with its own fields
 * It starts from the industry defaults the Super Admin maintains.
 */

import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Boxes, Sliders, Sparkles } from 'lucide-react';
import useCatalogStore from '../store/useCatalogStore';
import GeneralSettingsTab from '../components/settings/GeneralSettingsTab';
import ProductTypesTab from '../components/settings/ProductTypesTab';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import '../catalog.css';
import '../catalog-pages.css';

const TABS = [
  { key: 'types', label: 'Product types', icon: Boxes },
  { key: 'general', label: 'General', icon: Sliders },
];

export default function CatalogSettingsPage() {
  const navigate = useNavigate();
  const { settings, fetchSettings, settingsLoaded } = useCatalogStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === searchParams.get('tab')) ? searchParams.get('tab') : 'types';

  useEffect(() => {
    fetchSettings(true);
  }, [fetchSettings]);

  const counts = {
    types: (settings.types || []).length,
  };

  return (
    <div className="ui-page catalog-container cs-page">
      <PageHeader
        crumbs={['Catalogue', 'Settings']}
        title="Set up your products"
        subtitle="What you sell, how it's priced and the details you keep for each product."
        icon={Sliders}
        actions={<>
          {settings.tenant_industry_name && <span className="cs-industry" title="Set by the platform when your company was created"><Sparkles size={13} /> {settings.tenant_industry_name}</span>}
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => navigate('/module/catalog')}><ArrowLeft size={15} /> Back to products</button>
        </>}
      />

      <SegmentedTabs label="Catalogue settings" value={tab} onChange={(key) => setSearchParams({ tab: key }, { replace: true })}
        options={TABS.map(({ key, label, icon }) => ({ value: key, label, icon, count: counts[key] }))} />

      {!settingsLoaded ? (
        <div className="ui-card cg-state">Loading…</div>
      ) : (
        <>
          {tab === 'general' && <GeneralSettingsTab />}
          {tab === 'types' && <ProductTypesTab />}
        </>
      )}
    </div>
  );
}
