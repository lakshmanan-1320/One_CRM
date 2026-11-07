/**
 * frontend/src/features/catalog/components/settings/ProductTypesTab.jsx
 *
 * The kinds of product the company sells (Course, Study Material, Hostel...).
 * Each type has its own name, code prefix, allowed billing types and fields.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Boxes, Layers, Pencil, Plus, Receipt, Save, Trash2, Wallet, X } from 'lucide-react';
import { toast } from 'react-toastify';
import useCatalogStore from '../../store/useCatalogStore';
import FieldListEditor from '../FieldListEditor';
import { canDo, stripDraftFlags } from '../../catalogHelpers';

function toDraft(type) {
  return {
    name: type.name || '',
    code_prefix: type.code_prefix || '',
    is_active: type.is_active !== false,
    limitBilling: Array.isArray(type.billing_types),
    billing_types: Array.isArray(type.billing_types) ? type.billing_types : [],
    limitTax: Array.isArray(type.tax_rates),
    tax_rates: Array.isArray(type.tax_rates) ? type.tax_rates.map(Number) : [],
    field_definitions: type.field_definitions || [],
  };
}

function AddTypeDialog({ onClose, onCreate, isSaving }) {
  const [form, setForm] = useState({ name: '', code_prefix: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onCreate({
        name: form.name.trim(),
        code_prefix: form.code_prefix || undefined,
      });
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="catalog-modal-overlay" onClick={onClose}>
      <div className="catalog-modal" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="catalog-modal-header">
          <h2>Add product type</h2>
          <button type="button" className="btn-icon-action" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="catalog-modal-body">
            {error && <div className="catalog-alert error">{error}</div>}
            <div className="catalog-form-group">
              <label htmlFor="pt-name">Name <span className="required">*</span></label>
              <input id="pt-name" className="catalog-form-input" required maxLength={80} placeholder="e.g. Study Material, Hostel"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>
            <div className="catalog-form-group">
              <label htmlFor="pt-prefix">Code starts with (optional)</label>
              <input id="pt-prefix" className="catalog-form-input" maxLength={10} placeholder="e.g. MAT (blank = first letters of the name)"
                value={form.code_prefix} onChange={(e) => setForm({ ...form, code_prefix: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() })} />
            </div>
            <p className="catalog-muted" style={{ margin: 0 }}>You can add its fields after creating it.</p>
          </div>
          <div className="catalog-modal-footer">
            <button type="button" className="btn-catalog-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-catalog-primary" disabled={isSaving || !form.name.trim()}>Add product type</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductTypesTab() {
  const { settings, createType, updateType, deleteType, reorderTypes, isSaving } = useCatalogStore();
  const types = useMemo(() => settings.types || [], [settings.types]);
  const billingTypes = settings.billing_types || [];
  const taxRates = settings.tax_rates || [];
  const lookupSources = settings.options?.lookup_sources || [];

  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const canCreate = canDo(settings, 'settings', 'create');
  const canEdit = canDo(settings, 'settings', 'edit');
  const canDelete = canDo(settings, 'settings', 'delete');

  const selected = types.find((t) => t.type_id === selectedId) || types[0] || null;

  useEffect(() => {
    setDraft(selected ? toDraft(selected) : null);
    setDirty(false);
  }, [selected]);

  const patch = (changes) => {
    setDraft((d) => ({ ...d, ...changes }));
    setDirty(true);
  };

  const choose = (typeId) => {
    if (dirty && !window.confirm('You have unsaved changes to this product type. Leave them?')) return;
    setSelectedId(typeId);
  };

  const move = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= types.length) return;
    const copy = [...types];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    try {
      await reorderTypes(copy.map((t, i) => ({ type_id: t.type_id, sort_order: i + 1 })));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSave = async () => {
    if (!draft.name.trim()) {
      toast.error('Enter a name for this product type.');
      return;
    }
    if (draft.limitBilling && !draft.billing_types.length) {
      toast.error('Pick at least one billing type, or allow all of them.');
      return;
    }
    if (draft.limitTax && !draft.tax_rates.length) {
      toast.error('Pick at least one tax rate, or allow all of them.');
      return;
    }
    try {
      await updateType(selected.type_id, {
        name: draft.name.trim(),
        code_prefix: draft.code_prefix,
        is_active: draft.is_active,
        billing_types: draft.limitBilling ? draft.billing_types : null,
        tax_rates: draft.limitTax ? draft.tax_rates : null,
        field_definitions: draft.field_definitions.map((f, i) => ({ ...f, options: stripDraftFlags(f.options), order: i + 1 })),
      });
      setDirty(false);
      toast.success(`'${draft.name}' saved.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete the product type '${selected.name}'?`)) return;
    try {
      await deleteType(selected.type_id);
      setSelectedId(null);
      toast.success(`'${selected.name}' deleted.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreate = async (data) => {
    const created = await createType(data);
    setSelectedId(created?.type_id || null);
    toast.success(`'${data.name}' added. Now add its fields.`);
  };

  const toggleBilling = (value) => {
    const set = new Set(draft.billing_types.map(String));
    if (set.has(String(value))) set.delete(String(value));
    else set.add(String(value));
    patch({ billing_types: billingTypes.filter((b) => set.has(String(b.value))).map((b) => String(b.value)) });
  };

  const toggleTax = (value) => {
    const set = new Set(draft.tax_rates.map(Number));
    if (set.has(Number(value))) set.delete(Number(value));
    else set.add(Number(value));
    patch({ tax_rates: taxRates.filter((t) => set.has(Number(t.value))).map((t) => Number(t.value)) });
  };

  const nextCode = selected
    ? `${(draft?.code_prefix || 'ITEM').toUpperCase()}-${String(selected.next_code_number || 1).padStart(4, '0')}`
    : '';

  return (
    <div className="catalog-defaults">
      <aside className="catalog-defaults-list">
        <div className="catalog-defaults-list-head">
          <strong>Product types</strong>
          {canCreate && <button type="button" className="btn-catalog-secondary" onClick={() => setAddOpen(true)}><Plus size={14} /> Add</button>}
        </div>
        {types.map((t, idx) => (
          <div key={t.type_id} className={`catalog-defaults-item ${selected?.type_id === t.type_id ? 'active' : ''}`}>
            <button type="button" className="catalog-defaults-item-main" onClick={() => choose(t.type_id)}>
              <Boxes size={15} />
              <span>
                <strong>{t.name}</strong>
                <small>{t.item_count ?? 0} product{t.item_count === 1 ? '' : 's'} · {t.field_definitions.length} field{t.field_definitions.length === 1 ? '' : 's'}{t.is_active ? '' : ' · off'}</small>
              </span>
            </button>
            <span className="catalog-row-actions" hidden={!canEdit}>
              <button type="button" className="btn-icon-action" title="Move up" disabled={idx === 0 || isSaving} onClick={() => move(idx, -1)}><ArrowUp size={12} /></button>
              <button type="button" className="btn-icon-action" title="Move down" disabled={idx === types.length - 1 || isSaving} onClick={() => move(idx, 1)}><ArrowDown size={12} /></button>
            </span>
          </div>
        ))}
        <p className="catalog-muted catalog-list-hint">The order here is the order types appear when adding a product.</p>
      </aside>

      {draft && selected && (
        <div className="catalog-defaults-editor">
          <div className="catalog-defaults-editor-head">
            <div>
              {renaming ? (
                <input
                  className="catalog-form-input catalog-title-input"
                  maxLength={80}
                  value={draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  onBlur={() => setRenaming(false)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setRenaming(false); }}
                  aria-label="Product type name"
                  autoFocus
                />
              ) : (
                <h2 className="catalog-title-row">
                  {draft.name || selected.name}
                  {canEdit && <button type="button" className="btn-icon-action" title="Rename" onClick={() => setRenaming(true)}><Pencil size={14} /></button>}
                </h2>
              )}
              <p className="catalog-muted">
                {selected.item_count === 1 ? '1 product uses' : `${selected.item_count ?? 0} products use`} this type.
                {!canEdit && ' You can view this setup; ask your admin to change it.'}
              </p>
            </div>
            <div className="catalog-header-actions">
              <button type="button" className="btn-catalog-secondary" onClick={handleDelete} disabled={isSaving || selected.item_count > 0} hidden={!canDelete}
                title={selected.item_count > 0 ? 'Products use this type: switch it off instead' : 'Delete'}>
                <Trash2 size={14} /> Delete
              </button>
              <button type="button" className="btn-catalog-primary" onClick={handleSave} disabled={isSaving || !dirty} hidden={!canEdit}>
                <Save size={15} /> {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>

          <section className="catalog-toolbar-card">
            <div className="catalog-settings-grid catalog-settings-grid-4">
              <div className="catalog-form-group">
                <label htmlFor="pte-prefix">Code starts with</label>
                <input id="pte-prefix" className="catalog-form-input" maxLength={10} value={draft.code_prefix}
                  onChange={(e) => patch({ code_prefix: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() })} />
                <small className="catalog-muted">Next code: <strong>{nextCode}</strong></small>
              </div>
              <div className="catalog-form-group">
                <label htmlFor="pte-active">Status</label>
                <label className="catalog-switch-label" htmlFor="pte-active">
                  <input id="pte-active" type="checkbox" checked={draft.is_active} onChange={(e) => patch({ is_active: e.target.checked })} />
                  {draft.is_active ? 'On' : 'Off (hidden when adding products)'}
                </label>
              </div>
            </div>
          </section>

          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><Wallet size={17} /> Billing types for {draft.name || 'this type'}</h3>
            {billingTypes.length === 0 ? (
              <p className="catalog-muted">You have no billing types. Add them in the General tab.</p>
            ) : (
              <>
                <div className="catalog-check-row" style={{ marginTop: 0 }}>
                  <label><input type="radio" name="pte-billing" checked={!draft.limitBilling} onChange={() => patch({ limitBilling: false })} /> All billing types</label>
                  <label><input type="radio" name="pte-billing" checked={draft.limitBilling} onChange={() => patch({ limitBilling: true })} /> Only these:</label>
                </div>
                {draft.limitBilling && (
                  <div className="catalog-check-list" style={{ marginTop: 10 }}>
                    {billingTypes.map((b) => (
                      <label key={String(b.value)} className={draft.billing_types.includes(String(b.value)) ? 'is-on' : ''}>
                        <input type="checkbox" checked={draft.billing_types.includes(String(b.value))} onChange={() => toggleBilling(b.value)} />
                        {b.label}{b.active === false ? ' (off)' : ''}
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><Receipt size={17} /> Tax rates for {draft.name || 'this type'}</h3>
            {taxRates.length === 0 ? (
              <p className="catalog-muted">You have no tax rates. Add them in the General tab.</p>
            ) : (
              <>
                <div className="catalog-check-row" style={{ marginTop: 0 }}>
                  <label><input type="radio" name="pte-tax" checked={!draft.limitTax} onChange={() => patch({ limitTax: false })} /> All tax rates</label>
                  <label><input type="radio" name="pte-tax" checked={draft.limitTax} onChange={() => patch({ limitTax: true })} /> Only these:</label>
                </div>
                {draft.limitTax && (
                  <div className="catalog-check-list" style={{ marginTop: 10 }}>
                    {taxRates.map((t) => (
                      <label key={String(t.value)} className={draft.tax_rates.includes(Number(t.value)) ? 'is-on' : ''}>
                        <input type="checkbox" checked={draft.tax_rates.includes(Number(t.value))} onChange={() => toggleTax(t.value)} />
                        {t.label}{t.active === false ? ' (off)' : ''}
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="catalog-table-card">
            <div className="catalog-card-head">
              <h3 className="catalog-section-title"><Layers size={17} /> {draft.name || 'Type'} fields ({draft.field_definitions.length})</h3>
              <p className="catalog-muted">Only products of this type have these. Fields for every product are in the General tab.</p>
            </div>
            <FieldListEditor fields={draft.field_definitions} onChange={(v) => patch({ field_definitions: v })} lookupSources={lookupSources} />
          </section>
        </div>
      )}

      {addOpen && <AddTypeDialog isSaving={isSaving} onClose={() => setAddOpen(false)} onCreate={handleCreate} />}
    </div>
  );
}
