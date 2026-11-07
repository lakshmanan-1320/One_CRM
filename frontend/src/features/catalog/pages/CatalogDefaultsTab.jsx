/**
 * frontend/src/features/catalog/pages/CatalogDefaultsTab.jsx
 *
 * Super Admin → Module Management → Catalogue Defaults.
 * What each industry starts with in Products & Services: product types (each
 * with its own fields, code prefix and billing types), fields for every
 * product, currency, billing types, tax rates and default categories.
 * A company gets a copy the first time it opens its catalogue; changing these
 * doesn't touch companies that already have their own setup.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Boxes, Building2, ChevronDown, ChevronRight, FolderTree, Layers, Plus, Receipt, Save, Sliders, Trash2, Wallet, X } from 'lucide-react';
import { toast } from 'react-toastify';
import useCatalogDefaultsStore from '../store/useCatalogDefaultsStore';
import OptionListEditor from '../components/OptionListEditor';
import FieldListEditor from '../components/FieldListEditor';
import { stripDraftFlags, toFieldKey } from '../catalogHelpers';
import '../catalog.css';

/** [{ name, children, types }] <-> lines; "-" starts a sub-category of the line above. */
function treeToText(tree) {
  return (tree || []).flatMap((n) => [n.name, ...(n.children || []).map((c) => `- ${c.name}`)]).join('\n');
}
/** Keeps each category's product types from the previous tree (matched by name). */
function textToTree(text, previous = []) {
  const typesOf = new Map();
  const walk = (nodes) => (nodes || []).forEach((n) => {
    if (n.types?.length) typesOf.set(n.name.toLowerCase(), n.types);
    walk(n.children);
  });
  walk(previous);
  const node = (name) => ({ name, children: [], ...(typesOf.has(name.toLowerCase()) ? { types: typesOf.get(name.toLowerCase()) } : {}) });
  const tree = [];
  String(text || '').split('\n').forEach((raw) => {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith('-')) {
      const name = line.replace(/^-+\s*/, '').trim();
      if (!name) return;
      if (tree.length) tree[tree.length - 1].children.push(node(name));
      else tree.push(node(name));
    } else {
      tree.push(node(line));
    }
  });
  return tree;
}

function toDraft(t) {
  return {
    industry_name: t.industry_name || '',
    currency: t.currency || '',
    is_active: t.is_active !== false,
    billing_types: t.billing_types || [],
    tax_rates: t.tax_rates || [],
    field_definitions: t.field_definitions || [],
    item_types: (t.item_types || []).map((it) => ({ ...it, _saved: true })),
    categoriesText: treeToText(t.default_categories),
  };
}

function TypeCard({ type, billingTypes, taxRates = [], lookupSources, onChange, onRemove, open, onToggle }) {
  const limit = Array.isArray(type.billing_types);
  const allowed = new Set((type.billing_types || []).map(String));
  const toggleBilling = (value) => {
    const next = new Set(allowed);
    if (next.has(String(value))) next.delete(String(value));
    else next.add(String(value));
    onChange({ billing_types: billingTypes.filter((b) => next.has(String(b.value))).map((b) => String(b.value)) });
  };
  const limitTax = Array.isArray(type.tax_rates);
  const allowedTax = new Set((type.tax_rates || []).map(Number));
  const toggleTax = (value) => {
    const next = new Set(allowedTax);
    if (next.has(Number(value))) next.delete(Number(value));
    else next.add(Number(value));
    onChange({ tax_rates: taxRates.filter((t) => next.has(Number(t.value))).map((t) => Number(t.value)) });
  };
  return (
    <div className="catalog-type-card">
      <div className="catalog-type-card-head">
        <button type="button" className="catalog-type-card-toggle" onClick={onToggle} aria-expanded={open}>
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <strong>{type.name || 'New product type'}</strong>
          <code className="catalog-code">{type.key}</code>
          <span className="catalog-muted">{(type.field_definitions || []).length} fields{type.active === false ? ' · off' : ''}</span>
        </button>
        <button type="button" className="btn-icon-action danger" title="Remove this product type" onClick={onRemove}><Trash2 size={14} /></button>
      </div>
      {open && (
        <div className="catalog-type-card-body">
          <div className="catalog-settings-grid catalog-settings-grid-4">
            <div className="catalog-form-group">
              <label>Name</label>
              <input className="catalog-form-input" maxLength={80} value={type.name}
                onChange={(e) => onChange({ name: e.target.value, ...(type._saved ? {} : { key: toFieldKey(e.target.value) || type.key }) })} />
            </div>
            <div className="catalog-form-group">
              <label>Code starts with</label>
              <input className="catalog-form-input" maxLength={10} value={type.code_prefix || ''}
                onChange={(e) => onChange({ code_prefix: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() })} />
            </div>
            <div className="catalog-form-group">
              <label>Status</label>
              <label className="catalog-switch-label">
                <input type="checkbox" checked={type.active !== false} onChange={(e) => onChange({ active: e.target.checked })} />
                {type.active === false ? 'Off' : 'On'}
              </label>
            </div>
          </div>
          {billingTypes.length > 0 && (
            <div className="catalog-form-group">
              <label>Billing types</label>
              <div className="catalog-check-row" style={{ marginTop: 0 }}>
                <label><input type="radio" checked={!limit} onChange={() => onChange({ billing_types: null })} /> All</label>
                <label><input type="radio" checked={limit} onChange={() => onChange({ billing_types: [] })} /> Only these:</label>
              </div>
              {limit && (
                <div className="catalog-check-list" style={{ marginTop: 8 }}>
                  {billingTypes.map((b) => (
                    <label key={String(b.value)} className={allowed.has(String(b.value)) ? 'is-on' : ''}>
                      <input type="checkbox" checked={allowed.has(String(b.value))} onChange={() => toggleBilling(b.value)} /> {b.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          {taxRates.length > 0 && (
            <div className="catalog-form-group">
              <label>Tax rates</label>
              <div className="catalog-check-row" style={{ marginTop: 0 }}>
                <label><input type="radio" checked={!limitTax} onChange={() => onChange({ tax_rates: null })} /> All</label>
                <label><input type="radio" checked={limitTax} onChange={() => onChange({ tax_rates: [] })} /> Only these:</label>
              </div>
              {limitTax && (
                <div className="catalog-check-list" style={{ marginTop: 8 }}>
                  {taxRates.map((t) => (
                    <label key={String(t.value)} className={allowedTax.has(Number(t.value)) ? 'is-on' : ''}>
                      <input type="checkbox" checked={allowedTax.has(Number(t.value))} onChange={() => toggleTax(t.value)} /> {t.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          <FieldListEditor fields={type.field_definitions || []} onChange={(v) => onChange({ field_definitions: v })} lookupSources={lookupSources} />
        </div>
      )}
    </div>
  );
}

function AddIndustryDialog({ currencies, onClose, onCreate, isSaving }) {
  const [form, setForm] = useState({ industry_name: '', industry_key: '', type_name: '', currency: currencies[0]?.code || '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const typeName = form.type_name.trim();
      await onCreate({
        industry_name: form.industry_name.trim(),
        industry_key: form.industry_key || toFieldKey(form.industry_name),
        currency: form.currency,
        item_types: [{
          key: toFieldKey(typeName) || 'product',
          name: typeName,

          field_definitions: [],
          billing_types: null,
          active: true,
        }],
      });
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="catalog-modal-overlay" onClick={onClose}>
      <div className="catalog-modal" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="catalog-modal-header">
          <h2>Add industry</h2>
          <button type="button" className="btn-icon-action" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="catalog-modal-body">
            {error && <div className="catalog-alert error">{error}</div>}
            <div className="catalog-form-group">
              <label htmlFor="ai-name">Industry name *</label>
              <input id="ai-name" className="catalog-form-input" required value={form.industry_name} onChange={(e) => setForm({ ...form, industry_name: e.target.value })} autoFocus />
            </div>
            <div className="catalog-form-group">
              <label htmlFor="ai-key">Key (must match the company's industry)</label>
              <input id="ai-key" className="catalog-form-input" placeholder={toFieldKey(form.industry_name) || 'e.g. real_estate'} value={form.industry_key}
                onChange={(e) => setForm({ ...form, industry_key: toFieldKey(e.target.value) })} />
            </div>
            <div className="catalog-form-group">
              <label htmlFor="ai-type">First product type *</label>
              <input id="ai-type" className="catalog-form-input" required placeholder="e.g. Property" value={form.type_name} onChange={(e) => setForm({ ...form, type_name: e.target.value })} />
            </div>
            <div className="catalog-form-group">
              <label htmlFor="ai-cur">Currency</label>
              <select id="ai-cur" className="catalog-form-select" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="catalog-modal-footer">
            <button type="button" className="btn-catalog-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-catalog-primary" disabled={isSaving}>Add industry</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CatalogDefaultsTab() {
  const { templates, currencies, lookupSources, isLoading, isSaving, error, fetchOverview, saveTemplate, createTemplate } = useCatalogDefaultsStore();
  const [selectedKey, setSelectedKey] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [openType, setOpenType] = useState(0);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const selected = useMemo(
    () => templates.find((t) => t.industry_key === selectedKey) || templates[0] || null,
    [templates, selectedKey]
  );

  useEffect(() => {
    setDraft(selected ? toDraft(selected) : null);
    setDirty(false);
    setOpenType(0);
  }, [selected]);

  const patch = (changes) => {
    setDraft((d) => ({ ...d, ...changes }));
    setDirty(true);
  };

  const patchType = (index, changes) => {
    setDraft((d) => ({ ...d, item_types: d.item_types.map((t, i) => (i === index ? { ...t, ...changes } : t)) }));
    setDirty(true);
  };

  const addType = () => {
    const n = draft.item_types.length + 1;
    patch({ item_types: [...draft.item_types, { key: `type_${n}`, name: '', code_prefix: '', field_definitions: [], billing_types: null, active: true }] });
    setOpenType(draft.item_types.length);
  };

  const removeType = (index) => {
    if (draft.item_types.length <= 1) {
      toast.error('An industry needs at least one product type.');
      return;
    }
    if (!window.confirm(`Remove '${draft.item_types[index].name || 'this product type'}' from these defaults?`)) return;
    patch({ item_types: draft.item_types.filter((_, i) => i !== index) });
  };

  const choose = (key) => {
    if (dirty && !window.confirm('You have unsaved changes. Leave them?')) return;
    setSelectedKey(key);
  };

  const handleSave = async () => {
    const unnamed = draft.item_types.findIndex((t) => !t.name.trim());
    if (unnamed >= 0) {
      setOpenType(unnamed);
      toast.error('Every product type needs a name.');
      return;
    }
    try {
      await saveTemplate(selected.industry_key, {
        industry_name: draft.industry_name.trim(),
        currency: draft.currency,
        is_active: draft.is_active,
        billing_types: stripDraftFlags(draft.billing_types),
        tax_rates: stripDraftFlags(draft.tax_rates),
        field_definitions: draft.field_definitions.map((f, i) => ({ ...f, options: stripDraftFlags(f.options), order: i + 1 })),
        item_types: draft.item_types.map(({ _saved, ...t }) => ({
          ...t,
          name: t.name.trim(),

          code_prefix: t.code_prefix || undefined,
          field_definitions: (t.field_definitions || []).map((f, i) => ({ ...f, options: stripDraftFlags(f.options), order: i + 1 })),
        })),
        default_categories: textToTree(draft.categoriesText, selected.default_categories),
      });
      setDirty(false);
      toast.success(`${draft.industry_name} defaults saved. New companies in this industry will start with them.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreate = async (data) => {
    const created = await createTemplate(data);
    setSelectedKey(created.industry_key);
    toast.success(`${created.industry_name} added. Now add its fields and lists.`);
  };

  if (isLoading && !templates.length) return <div className="catalog-state-wrap">Loading industry defaults…</div>;
  if (error) return <div className="catalog-alert error">{error}</div>;

  return (
    <div className="catalog-defaults">
      <aside className="catalog-defaults-list">
        <div className="catalog-defaults-list-head">
          <strong>Industries</strong>
          <button type="button" className="btn-catalog-secondary" onClick={() => setAddOpen(true)}><Plus size={14} /> Add</button>
        </div>
        {templates.map((t) => (
          <button
            key={t.industry_key}
            type="button"
            className={`catalog-defaults-item ${selected?.industry_key === t.industry_key ? 'active' : ''}`}
            onClick={() => choose(t.industry_key)}
          >
            <Building2 size={15} />
            <span>
              <strong>{t.industry_name}</strong>
              <small>{(t.item_types || []).map((it) => it.name).join(', ') || 'No product types'}{t.is_active === false ? ' · off' : ''}</small>
            </span>
          </button>
        ))}
      </aside>

      {draft && selected && (
        <div className="catalog-defaults-editor">
          <div className="catalog-defaults-editor-head">
            <div>
              <h2>{draft.industry_name || selected.industry_key}</h2>
              <p className="catalog-muted">
                Key <code className="catalog-code">{selected.industry_key}</code> · used when a company's industry is “{selected.industry_key}”.
                Companies that already set up their catalogue keep their own copy.
              </p>
            </div>
            <button type="button" className="btn-catalog-primary" onClick={handleSave} disabled={isSaving || !dirty}>
              <Save size={15} /> {isSaving ? 'Saving…' : 'Save defaults'}
            </button>
          </div>

          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><Sliders size={17} /> Industry</h3>
            <div className="catalog-settings-grid catalog-settings-grid-4">
              <div className="catalog-form-group">
                <label htmlFor="cd-name">Industry name</label>
                <input id="cd-name" className="catalog-form-input" value={draft.industry_name} onChange={(e) => patch({ industry_name: e.target.value })} />
              </div>
              <div className="catalog-form-group">
                <label htmlFor="cd-cur">Currency</label>
                <select id="cd-cur" className="catalog-form-select" value={draft.currency} onChange={(e) => patch({ currency: e.target.value })}>
                  {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
                </select>
              </div>
              <div className="catalog-form-group">
                <label>Available</label>
                <label className="catalog-switch-label">
                  <input type="checkbox" checked={draft.is_active} onChange={(e) => patch({ is_active: e.target.checked })} />
                  {draft.is_active ? 'On' : 'Off (companies get the general defaults)'}
                </label>
              </div>
            </div>
          </section>

          <section className="catalog-toolbar-card">
            <div className="catalog-card-head-row">
              <h3 className="catalog-section-title"><Boxes size={17} /> Product types ({draft.item_types.length})</h3>
              <button type="button" className="btn-catalog-secondary" onClick={addType}><Plus size={14} /> Add product type</button>
            </div>
            <p className="catalog-muted">Each type has its own fields, code prefix and billing types. Companies can add or change types later.</p>
            <div className="catalog-type-cards">
              {draft.item_types.map((t, i) => (
                <TypeCard
                  key={`${t.key}-${i}`}
                  type={t}
                  billingTypes={draft.billing_types}
                  taxRates={draft.tax_rates}
                  lookupSources={lookupSources}
                  open={openType === i}
                  onToggle={() => setOpenType(openType === i ? -1 : i)}
                  onChange={(changes) => patchType(i, changes)}
                  onRemove={() => removeType(i)}
                />
              ))}
            </div>
          </section>

          <div className="catalog-settings-columns">
            <section className="catalog-toolbar-card">
              <h3 className="catalog-section-title"><Wallet size={17} /> Billing types</h3>
              <OptionListEditor options={draft.billing_types} onChange={(v) => patch({ billing_types: v })} addLabel="Add" labelPlaceholder="e.g. Per semester" />
            </section>
            <section className="catalog-toolbar-card">
              <h3 className="catalog-section-title"><Receipt size={17} /> Tax rates</h3>
              <OptionListEditor options={draft.tax_rates} onChange={(v) => patch({ tax_rates: v })} numeric addLabel="Add" labelPlaceholder="Name, e.g. GST 18%" />
            </section>
          </div>

          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><FolderTree size={17} /> Default categories</h3>
            <p className="catalog-muted">One per line. Start a line with a dash (-) to make it a sub-category of the line above.</p>
            <textarea
              className="catalog-form-textarea catalog-mono"
              rows={7}
              value={draft.categoriesText}
              onChange={(e) => patch({ categoriesText: e.target.value })}
              placeholder={'Undergraduate Programs\n- Engineering\n- Arts\nPostgraduate Programs'}
            />
          </section>

          <section className="catalog-table-card">
            <div className="catalog-card-head">
              <h3 className="catalog-section-title"><Layers size={17} /> Fields for every product</h3>
              <p className="catalog-muted">Every product type gets these, on top of its own fields.</p>
            </div>
            <FieldListEditor fields={draft.field_definitions} onChange={(v) => patch({ field_definitions: v })} lookupSources={lookupSources} />
          </section>
        </div>
      )}

      {addOpen && <AddIndustryDialog currencies={currencies} isSaving={isSaving} onClose={() => setAddOpen(false)} onCreate={handleCreate} />}
    </div>
  );
}
