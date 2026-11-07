/**
 * frontend/src/features/catalog/components/settings/GeneralSettingsTab.jsx
 *
 * Settings every product shares: default currency, billing types, tax rates
 * and fields that every product type has.
 */

import React, { useEffect, useState } from 'react';
import { Layers, Receipt, Save, Sliders, Wallet } from 'lucide-react';
import { toast } from 'react-toastify';
import useCatalogStore from '../../store/useCatalogStore';
import OptionListEditor from '../OptionListEditor';
import FieldListEditor from '../FieldListEditor';
import { canDo, stripDraftFlags } from '../../catalogHelpers';

export default function GeneralSettingsTab() {
  const { settings, updateSettings, isSaving } = useCatalogStore();
  const [currency, setCurrency] = useState('');
  const [billingTypes, setBillingTypes] = useState([]);
  const [taxRates, setTaxRates] = useState([]);
  const [fields, setFields] = useState([]);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setCurrency(settings.currency || '');
    setBillingTypes(settings.billing_types || []);
    setTaxRates(settings.tax_rates || []);
    setFields(settings.field_definitions || []);
    setDirty(false);
  }, [settings]);

  const change = (setter) => (value) => {
    setter(value);
    setDirty(true);
  };

  const currencies = settings.options?.currencies || [];
  const lookupSources = settings.options?.lookup_sources || [];

  const handleSave = async () => {
    if (billingTypes.length && !billingTypes.some((b) => b.active !== false)) {
      toast.error('Switch on at least one billing type, or delete them all.');
      return;
    }
    try {
      await updateSettings({
        currency: currency || undefined,
        billing_types: stripDraftFlags(billingTypes),
        tax_rates: stripDraftFlags(taxRates),
        field_definitions: fields.map((f, i) => ({ ...f, options: stripDraftFlags(f.options), order: i + 1 })),
      });
      setDirty(false);
      toast.success('Settings saved.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="catalog-tab-body">
      {!canDo(settings, 'settings', 'edit') && (
        <div className="catalog-alert info">You can view these settings. Ask your admin if something needs to change.</div>
      )}
      <div className="catalog-tab-actions" hidden={!canDo(settings, 'settings', 'edit')}>
        <button type="button" className="btn-catalog-primary" onClick={handleSave} disabled={isSaving || !dirty}>
          <Save size={15} /> {isSaving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      <section className="catalog-toolbar-card">
        <h3 className="catalog-section-title"><Sliders size={17} /> Currency</h3>
        <div className="catalog-settings-grid catalog-settings-grid-4">
          <div className="catalog-form-group">
            <label htmlFor="cs-currency">Default currency</label>
            <select id="cs-currency" className="catalog-form-select" value={currency} onChange={(e) => change(setCurrency)(e.target.value)}>
              {!currencies.some((c) => c.code === currency) && currency && <option value={currency}>{currency}</option>}
              {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name} ({c.symbol})</option>)}
            </select>
          </div>
        </div>
      </section>

      <div className="catalog-settings-columns">
        <section className="catalog-toolbar-card">
          <h3 className="catalog-section-title"><Wallet size={17} /> Billing types</h3>
          <p className="catalog-muted">How a price is charged. Each product type can limit which ones it uses.</p>
          <OptionListEditor options={billingTypes} onChange={change(setBillingTypes)} addLabel="Add" labelPlaceholder="e.g. Per semester" emptyText="No billing types: products won't ask for one." />
        </section>
        <section className="catalog-toolbar-card">
          <h3 className="catalog-section-title"><Receipt size={17} /> Tax rates</h3>
          <p className="catalog-muted">The rates people can pick on a product. With none, any rate can be typed.</p>
          <OptionListEditor options={taxRates} onChange={change(setTaxRates)} numeric addLabel="Add" labelPlaceholder="Name, e.g. GST 18%" emptyText="No tax rates: any rate can be typed." />
        </section>
      </div>

      <section className="catalog-table-card">
        <div className="catalog-card-head">
          <h3 className="catalog-section-title"><Layers size={17} /> Fields for every product ({fields.length})</h3>
          <p className="catalog-muted">These appear on every product, whatever its type. Fields for one type are set in Product types.</p>
        </div>
        <FieldListEditor fields={fields} onChange={change(setFields)} lookupSources={lookupSources} />
      </section>
    </div>
  );
}
