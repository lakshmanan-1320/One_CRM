/**
 * frontend/src/features/catalog/components/CatalogItemModal.jsx
 *
 * Add / edit a product. Everything on this form comes from the company's
 * setup: first the product type (Course, Study Material...), which decides
 * the fields, the categories that can be used and the allowed billing types;
 * then price and tax.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { X, Save, AlertCircle, Package } from 'lucide-react';
import useCatalogStore from '../store/useCatalogStore';
import CategoryTreeSelect from './CategoryTreeSelect';
import DynamicFieldInput from './DynamicFieldInput';
import { billingTypesForType, canDo, categoriesForType, fieldsForType, taxRatesForType } from '../catalogHelpers';

const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Options that are on, plus the current value even if it was switched off since. */
function visibleOptions(list, current) {
  return (list || []).filter((o) => o.active !== false || String(o.value) === String(current));
}

export default function CatalogItemModal({ isOpen, onClose, item = null, defaultTypeId = null }) {
  const {
    settings, categories, createItem, updateItem, createCategory, isSaving, lookupOptions, fetchLookupOptions,
  } = useCatalogStore();

  const isEditing = Boolean(item?.item_id);
  const allTypes = useMemo(() => settings.types || [], [settings.types]);
  const currencies = settings.options?.currencies || [];

  const [typeId, setTypeId] = useState(null);
  const [formData, setFormData] = useState({});
  const [customFields, setCustomFields] = useState({});
  const [validationError, setValidationError] = useState('');
  const [showAddCategoryInput, setShowAddCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  // Types to choose from: those switched on, plus the product's own type.
  const typeChoices = allTypes.filter((t) => t.is_active || t.type_id === item?.type_id);
  const type = allTypes.find((t) => t.type_id === typeId) || null;
  const fieldDefs = useMemo(() => fieldsForType(settings, type), [settings, type]);
  const billingTypes = billingTypesForType(settings, type);
  const taxRates = taxRatesForType(settings, type);
  const typeCategories = categoriesForType(categories, typeId);
  const singular = type?.name || 'Product';

  useEffect(() => {
    if (!isOpen) return;
    const initialType = item?.type_id
      || (defaultTypeId && allTypes.some((t) => t.type_id === defaultTypeId && t.is_active) ? defaultTypeId : null)
      || (allTypes.filter((t) => t.is_active).length === 1 ? allTypes.find((t) => t.is_active).type_id : null);
    const t = allTypes.find((x) => x.type_id === initialType) || null;
    setTypeId(initialType);
    if (item) {
      setFormData({
        name: item.name || '',
        code: item.code || '',
        category_id: item.category_id || '',
        base_price: item.base_price ?? 0,
        currency: item.currency || settings.currency || '',
        tax_rate: item.tax_rate ?? 0,
        billing_type: item.billing_type ?? '',
        status: item.status || 'active',
        description: item.description || '',
      });
      setCustomFields(item.custom_fields || {});
    } else {
      setFormData({
        name: '',
        code: '',
        category_id: '',
        base_price: 0,
        currency: settings.currency || '',
        tax_rate: taxRatesForType(settings, t).find((r) => r.active !== false)?.value ?? 0,
        billing_type: billingTypesForType(settings, t).find((b) => b.active !== false)?.value ?? '',
        status: 'active',
        description: '',
      });
      setCustomFields({});
    }
    setValidationError('');
    setShowAddCategoryInput(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, isOpen]);

  // Linked list fields load their options from the CRM.
  useEffect(() => {
    if (!isOpen) return;
    fieldDefs.filter((f) => f.type === 'lookup' && f.source).forEach((f) => fetchLookupOptions(f.source));
  }, [isOpen, fieldDefs, fetchLookupOptions]);

  if (!isOpen) return null;

  /** Choosing another type: keep values that still fit, drop the rest. */
  const chooseType = (nextId) => {
    const next = allTypes.find((t) => t.type_id === nextId) || null;
    setTypeId(nextId || null);
    setFormData((prev) => {
      const allowedBilling = billingTypesForType(settings, next);
      const billingOk = allowedBilling.some((b) => String(b.value) === String(prev.billing_type));
      const categoryOk = !prev.category_id || categoriesForType(categories, nextId).some((c) => c.category_id === prev.category_id);
      const allowedTax = taxRatesForType(settings, next);
      const taxOk = !allowedTax.length || allowedTax.some((r) => Number(r.value) === Number(prev.tax_rate));
      return {
        ...prev,
        tax_rate: taxOk ? prev.tax_rate : (allowedTax.find((r) => r.active !== false)?.value ?? prev.tax_rate),
        billing_type: billingOk ? prev.billing_type : (allowedBilling.find((b) => b.active !== false)?.value ?? ''),
        category_id: categoryOk ? prev.category_id : '',
      };
    });
  };

  const handleBaseChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleQuickCreateCategory = async (e) => {
    e?.preventDefault?.();
    if (!newCategoryName.trim()) return;
    setIsCreatingCategory(true);
    try {
      const created = await createCategory({
        name: newCategoryName.trim(),
        parent_id: formData.category_id || null,
        type_ids: typeId ? [typeId] : [],
      });
      if (created?.category_id) setFormData((prev) => ({ ...prev, category_id: created.category_id }));
      setNewCategoryName('');
      setShowAddCategoryInput(false);
    } catch (err) {
      setValidationError(err.message || 'Could not create the category.');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');
    if (typeChoices.length > 1 && !typeId) {
      setValidationError('Choose what kind of product this is.');
      return;
    }
    if (!formData.name.trim()) {
      setValidationError(`${singular} name is required.`);
      return;
    }
    const missing = fieldDefs.find((def) => def.required && isBlank(customFields[def.key]));
    if (missing) {
      setValidationError(`'${missing.label}' is required.`);
      return;
    }

    const keys = new Set(fieldDefs.map((f) => f.key));
    try {
      const payload = {
        ...formData,
        type_id: typeId || undefined,
        category_id: formData.category_id || null,
        code: formData.code.trim() || null,
        base_price: Number(formData.base_price) || 0,
        tax_rate: Number(formData.tax_rate) || 0,
        billing_type: formData.billing_type || null,
        currency: formData.currency || null,
        custom_fields: Object.fromEntries(Object.entries(customFields).filter(([k]) => keys.has(k))),
      };
      if (isEditing) await updateItem(item.item_id, payload);
      else await createItem(payload);
      onClose();
    } catch (err) {
      setValidationError(err.message || 'Could not save.');
    }
  };

  const codePreview = type?.code_prefix
    ? `${type.code_prefix}-${String(type.next_code_number || 1).padStart(4, '0')}`
    : null;

  return (
    <div className="catalog-modal-overlay" onClick={onClose}>
      <div className="catalog-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="catalog-item-title">
        <div className="catalog-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <div className="catalog-modal-icon"><Package size={18} /></div>
            <h2 id="catalog-item-title">{isEditing ? `Edit ${singular.toLowerCase()}` : `Add ${type ? singular.toLowerCase() : 'product'}`}</h2>
          </div>
          <button type="button" className="btn-icon-action" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="catalog-modal-body">
            {validationError && (
              <div className="catalog-alert error"><AlertCircle size={16} /><span>{validationError}</span></div>
            )}

            {typeChoices.length > 1 && (
              <div className="catalog-form-group">
                <label>What are you adding? <span className="required">*</span></label>
                <div className="catalog-type-picker" role="radiogroup">
                  {typeChoices.map((t) => (
                    <button
                      key={t.type_id}
                      type="button"
                      role="radio"
                      aria-checked={typeId === t.type_id}
                      className={`catalog-type-option ${typeId === t.type_id ? 'active' : ''}`}
                      onClick={() => chooseType(t.type_id)}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(type || typeChoices.length <= 1) && (
              <>
                <div className="catalog-form-grid">
                  <div className="catalog-form-group catalog-form-col-full">
                    <label htmlFor="catalog-item-name">{singular} name <span className="required">*</span></label>
                    <input id="catalog-item-name" type="text" name="name" className="catalog-form-input" value={formData.name || ''}
                      onChange={handleBaseChange} maxLength={250} required autoFocus />
                  </div>

                  <div className="catalog-form-group">
                    <label htmlFor="catalog-item-code">Code</label>
                    <input id="catalog-item-code" type="text" name="code" className="catalog-form-input"
                      placeholder={isEditing ? '' : codePreview ? `Blank = next number (${codePreview})` : 'Blank = next number'}
                      value={formData.code || ''} onChange={handleBaseChange} maxLength={100} />
                  </div>

                  <div className="catalog-form-group">
                    <div className="catalog-label-row">
                      <label htmlFor="catalog-item-category">Category</label>
                      {!showAddCategoryInput && (canDo(settings, 'categories', 'create') || canDo(settings, 'products', 'create')) && (
                        <button type="button" className="catalog-link-btn" onClick={() => setShowAddCategoryInput(true)}>
                          + New{formData.category_id ? ' sub-category' : ' category'}
                        </button>
                      )}
                    </div>
                    {showAddCategoryInput ? (
                      <div className="catalog-inline-add">
                        <input type="text" className="catalog-form-input" placeholder="Category name" value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleQuickCreateCategory(e); }} autoFocus />
                        <button type="button" className="btn-catalog-primary" disabled={isCreatingCategory || !newCategoryName.trim()} onClick={handleQuickCreateCategory}>Save</button>
                        <button type="button" className="btn-catalog-secondary" onClick={() => { setShowAddCategoryInput(false); setNewCategoryName(''); }}>Cancel</button>
                      </div>
                    ) : (
                      <CategoryTreeSelect id="catalog-item-category" categories={typeCategories} value={formData.category_id}
                        onChange={(v) => setFormData((prev) => ({ ...prev, category_id: v || '' }))} />
                    )}
                  </div>

                  <div className="catalog-form-group">
                    <label htmlFor="catalog-item-price">Base price</label>
                    <div className="catalog-input-group">
                      {currencies.length > 0 ? (
                        <select name="currency" className="catalog-form-select" value={formData.currency || ''} onChange={handleBaseChange} aria-label="Currency">
                          {!currencies.some((c) => c.code === formData.currency) && formData.currency && <option value={formData.currency}>{formData.currency}</option>}
                          {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                        </select>
                      ) : (
                        <span className="catalog-input-addon">{formData.currency}</span>
                      )}
                      <input id="catalog-item-price" type="number" name="base_price" min="0" step="any" className="catalog-form-input"
                        value={formData.base_price ?? 0} onChange={handleBaseChange} />
                    </div>
                  </div>

                  {billingTypes.length > 0 && (
                    <div className="catalog-form-group">
                      <label htmlFor="catalog-item-billing">Billing type</label>
                      <select id="catalog-item-billing" name="billing_type" className="catalog-form-select" value={formData.billing_type ?? ''} onChange={handleBaseChange}>
                        {visibleOptions(billingTypes, formData.billing_type).map((b) => (
                          <option key={String(b.value)} value={b.value}>{b.label}{b.active === false ? ' (no longer offered)' : ''}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="catalog-form-group">
                    <label htmlFor="catalog-item-tax">Tax</label>
                    {taxRates.length > 0 ? (
                      <select id="catalog-item-tax" name="tax_rate" className="catalog-form-select" value={String(formData.tax_rate ?? 0)} onChange={handleBaseChange}>
                        {!taxRates.some((t) => Number(t.value) === Number(formData.tax_rate)) && (
                          <option value={String(formData.tax_rate)}>{formData.tax_rate}%</option>
                        )}
                        {visibleOptions(taxRates, Number(formData.tax_rate)).map((t) => (
                          <option key={String(t.value)} value={String(t.value)}>{t.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input id="catalog-item-tax" type="number" name="tax_rate" min="0" max="100" step="any" className="catalog-form-input" value={formData.tax_rate ?? 0} onChange={handleBaseChange} />
                    )}
                  </div>

                  <div className="catalog-form-group">
                    <label htmlFor="catalog-item-status">Status</label>
                    <select id="catalog-item-status" name="status" className="catalog-form-select" value={formData.status || 'active'} onChange={handleBaseChange}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>

                  <div className="catalog-form-group catalog-form-col-full">
                    <label htmlFor="catalog-item-desc">Description</label>
                    <textarea id="catalog-item-desc" name="description" className="catalog-form-textarea" value={formData.description || ''} onChange={handleBaseChange} />
                  </div>
                </div>

                {fieldDefs.length > 0 && (
                  <div className="catalog-form-section">
                    <h4 className="catalog-form-section-title">{singular} details</h4>
                    <div className="catalog-form-grid">
                      {fieldDefs.map((field) => (
                        <div key={field.key} className={`catalog-form-group ${field.type === 'textarea' || field.type === 'multiselect' ? 'catalog-form-col-full' : ''}`}>
                          <label htmlFor={`catalog-field-${field.key}`}>
                            {field.label} {field.required && <span className="required">*</span>}
                          </label>
                          <DynamicFieldInput
                            field={field}
                            value={customFields[field.key]}
                            onChange={(v) => setCustomFields((prev) => ({ ...prev, [field.key]: v }))}
                            lookupOptions={lookupOptions[field.source] || []}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="catalog-modal-footer">
            <button type="button" className="btn-catalog-secondary" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" className="btn-catalog-primary" disabled={isSaving || (typeChoices.length > 1 && !typeId)}>
              <Save size={15} />
              {isSaving ? 'Saving…' : isEditing ? 'Save changes' : `Add ${type ? singular.toLowerCase() : 'product'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
