/**
 * frontend/src/features/catalog/components/FieldListEditor.jsx
 *
 * The list of custom fields for catalogue items, with an add/edit dialog.
 * Used by the company's Catalogue Settings and the Super Admin's industry defaults.
 */

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from 'lucide-react';
import OptionListEditor from './OptionListEditor';
import { FIELD_TYPES, fieldTypeLabel, hasOptions, toFieldKey } from '../catalogHelpers';

const EMPTY_FIELD = {
  label: '',
  key: '',
  type: 'text',
  required: false,
  show_in_table: true,
  show_in_filter: false,
  placeholder: '',
  options: [],
  source: '',
};

function Toggle({ on, onClick, onText = 'Yes', offText = 'No', tone = 'green', title }) {
  return (
    <button type="button" className={`catalog-chip-toggle ${on ? `on tone-${tone}` : ''}`} onClick={onClick} title={title}>
      {on ? onText : offText}
    </button>
  );
}

export default function FieldListEditor({ fields = [], onChange, lookupSources = [] }) {
  const [editingKey, setEditingKey] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FIELD);
  const [error, setError] = useState('');

  const sourceLabel = (key) => lookupSources.find((s) => s.key === key)?.label || key;
  const types = FIELD_TYPES.filter((t) => t.value !== 'lookup' || lookupSources.length > 0 || form.type === 'lookup');

  const openAdd = () => {
    setEditingKey(null);
    setForm(EMPTY_FIELD);
    setError('');
    setIsOpen(true);
  };

  const openEdit = (field) => {
    setEditingKey(field.key);
    setForm({
      ...EMPTY_FIELD,
      ...field,
      placeholder: field.placeholder || '',
      source: field.source || '',
      options: field.options || [],
    });
    setError('');
    setIsOpen(true);
  };

  const patchField = (key, patch) => onChange(fields.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  const move = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    const copy = [...fields];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    onChange(copy.map((f, i) => ({ ...f, order: i + 1 })));
  };

  const remove = (field) => {
    if (!window.confirm(`Delete the field "${field.label}"? Values already saved on items stay in the database but are no longer shown.`)) return;
    onChange(fields.filter((f) => f.key !== field.key));
  };

  const save = (e) => {
    e.preventDefault();
    setError('');
    const label = form.label.trim();
    if (!label) return setError('Enter a field name.');
    const key = editingKey || toFieldKey(form.key || label);
    if (!key) return setError('The field key needs at least one letter or number.');
    if (!editingKey && fields.some((f) => f.key === key)) return setError(`A field with the key "${key}" already exists.`);
    if (hasOptions(form.type) && !(form.options || []).some((o) => o.active !== false)) {
      return setError('Add at least one option that is switched on.');
    }
    if (form.type === 'lookup' && !form.source) return setError('Choose which list this field reads from.');

    const field = {
      key,
      label,
      type: form.type,
      required: Boolean(form.required),
      show_in_table: Boolean(form.show_in_table),
      show_in_filter: Boolean(form.show_in_filter),
      placeholder: form.placeholder.trim() || null,
      options: hasOptions(form.type) ? form.options.map(({ _new, ...o }) => o) : [],
      source: form.type === 'lookup' ? form.source : null,
    };

    if (editingKey) {
      onChange(fields.map((f) => (f.key === editingKey ? { ...f, ...field } : f)));
    } else {
      onChange([...fields, { ...field, order: fields.length + 1 }]);
    }
    setIsOpen(false);
  };

  return (
    <>
      <div className="catalog-table-wrapper">
        <table className="catalog-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Type</th>
              <th>Required</th>
              <th>Show in list</th>
              <th>Filter</th>
              <th>Options</th>
              <th style={{ width: '150px', textAlign: 'right' }}>
                <button type="button" className="btn-catalog-secondary" onClick={openAdd}>
                  <Plus size={14} /> Add field
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {fields.length === 0 ? (
              <tr>
                <td colSpan="7" className="catalog-empty-cell">No custom fields yet. Use “Add field” to create one.</td>
              </tr>
            ) : fields.map((field, idx) => (
              <tr key={field.key}>
                <td>
                  <strong className="catalog-strong">{field.label}</strong>
                  <div><code className="catalog-code">{field.key}</code></div>
                </td>
                <td><span className="catalog-cat-badge">{fieldTypeLabel(field.type)}</span></td>
                <td>
                  <Toggle on={field.required} onClick={() => patchField(field.key, { required: !field.required })} offText="Optional" tone="red" title="Click to switch" />
                </td>
                <td>
                  <Toggle on={field.show_in_table} onClick={() => patchField(field.key, { show_in_table: !field.show_in_table })} title="Click to switch" />
                </td>
                <td>
                  <Toggle on={field.show_in_filter} onClick={() => patchField(field.key, { show_in_filter: !field.show_in_filter })} title="Click to switch" />
                </td>
                <td className="catalog-options-cell">
                  {hasOptions(field.type)
                    ? (field.options || []).map((o) => (
                      <span key={String(o.value)} className={`catalog-option-pill ${o.active === false ? 'is-off' : ''}`}>{o.label}</span>
                    ))
                    : field.type === 'lookup'
                      ? <span className="catalog-muted">From: {sourceLabel(field.source)}</span>
                      : <span className="catalog-muted">{field.placeholder || '—'}</span>}
                </td>
                <td>
                  <div className="catalog-row-actions is-end">
                    <button type="button" className="btn-icon-action" title="Move up" disabled={idx === 0} onClick={() => move(idx, -1)}><ArrowUp size={13} /></button>
                    <button type="button" className="btn-icon-action" title="Move down" disabled={idx === fields.length - 1} onClick={() => move(idx, 1)}><ArrowDown size={13} /></button>
                    <button type="button" className="btn-icon-action" title="Edit" onClick={() => openEdit(field)}><Pencil size={14} /></button>
                    <button type="button" className="btn-icon-action danger" title="Delete" onClick={() => remove(field)}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isOpen && (
        <div className="catalog-modal-overlay" onClick={() => setIsOpen(false)}>
          <div className="catalog-modal" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="catalog-modal-header">
              <h2>{editingKey ? 'Edit field' : 'Add field'}</h2>
              <button type="button" className="btn-icon-action" onClick={() => setIsOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={save}>
              <div className="catalog-modal-body">
                {error && <div className="catalog-alert error">{error}</div>}
                <div className="catalog-form-grid">
                  <div className="catalog-form-group">
                    <label>Field name <span className="required">*</span></label>
                    <input
                      type="text"
                      className="catalog-form-input"
                      placeholder="e.g. Duration, Department"
                      value={form.label}
                      maxLength={100}
                      onChange={(e) => setForm({ ...form, label: e.target.value })}
                      autoFocus
                    />
                  </div>
                  <div className="catalog-form-group">
                    <label>Key {editingKey ? '(fixed)' : '(optional)'}</label>
                    <input
                      type="text"
                      className="catalog-form-input"
                      placeholder={toFieldKey(form.label) || 'made from the name'}
                      value={editingKey || form.key}
                      disabled={Boolean(editingKey)}
                      onChange={(e) => setForm({ ...form, key: e.target.value })}
                    />
                  </div>
                  <div className="catalog-form-group">
                    <label>Type</label>
                    <select className="catalog-form-select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                      {types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  {form.type === 'lookup' ? (
                    <div className="catalog-form-group">
                      <label>Reads from</label>
                      <select className="catalog-form-select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                        <option value="">Choose a list…</option>
                        {lookupSources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                  ) : (
                    <div className="catalog-form-group">
                      <label>Hint</label>
                      <input
                        type="text"
                        className="catalog-form-input"
                        placeholder="e.g. 2 Years / 4 Semesters"
                        value={form.placeholder}
                        maxLength={160}
                        onChange={(e) => setForm({ ...form, placeholder: e.target.value })}
                      />
                    </div>
                  )}
                </div>

                {hasOptions(form.type) && (
                  <div className="catalog-form-group">
                    <label>Options</label>
                    <OptionListEditor options={form.options} onChange={(options) => setForm({ ...form, options })} />
                  </div>
                )}

                <div className="catalog-check-row">
                  <label><input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} /> Required</label>
                  <label><input type="checkbox" checked={form.show_in_table} onChange={(e) => setForm({ ...form, show_in_table: e.target.checked })} /> Show in list</label>
                  <label><input type="checkbox" checked={form.show_in_filter} onChange={(e) => setForm({ ...form, show_in_filter: e.target.checked })} /> Use as filter</label>
                </div>
              </div>
              <div className="catalog-modal-footer">
                <button type="button" className="btn-catalog-secondary" onClick={() => setIsOpen(false)}>Cancel</button>
                <button type="submit" className="btn-catalog-primary">{editingKey ? 'Save field' : 'Add field'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
