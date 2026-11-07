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
import '../catalog.css';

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
    <div className="catalog-container">
      <div className="catalog-header">
        <div>
          <button type="button" className="btn-catalog-secondary" style={{ marginBottom: '10px' }} onClick={() => navigate('/module/catalog')}>
            <ArrowLeft size={14} /> Back to products
          </button>
          <div className="catalog-title-wrap">
            <span className="catalog-eyebrow">Catalogue settings</span>
            <h1>Set up your products</h1>
            <p>What you sell, how it's priced and the details you keep for each product.</p>
          </div>
        </div>
        {settings.tenant_industry_name && (
          <span className="catalog-industry-chip" title="Set by the platform when your company was created">
            <Sparkles size={13} /> {settings.tenant_industry_name}
          </span>
        )}
      </div>

      <div className="catalog-pill-tabs catalog-settings-tabs" role="tablist">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`catalog-pill-tab ${tab === key ? 'active' : ''}`}
            onClick={() => setSearchParams({ tab: key }, { replace: true })}
          >
            <Icon size={14} /> {label}{counts[key] !== undefined ? ` (${counts[key]})` : ''}
          </button>
        ))}
      </div>

      {!settingsLoaded ? (
        <div className="catalog-state-wrap">Loading…</div>
      ) : (
        <>
          {tab === 'general' && <GeneralSettingsTab />}
          {tab === 'types' && <ProductTypesTab />}
        </>
      )}
    </div>
  );
}
