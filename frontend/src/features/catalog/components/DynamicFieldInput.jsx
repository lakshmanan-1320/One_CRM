/**
 * frontend/src/features/catalog/components/DynamicFieldInput.jsx
 *
 * One custom field on the item form, drawn from its definition.
 * Switched-off options are hidden, except the one an item already uses.
 */

import React from 'react';
import { activeOptions } from '../catalogHelpers';

export default function DynamicFieldInput({ field, value, onChange, lookupOptions = [] }) {
  const id = `catalog-field-${field.key}`;
  const empty = value === undefined || value === null ? '' : value;

  if (field.type === 'select') {
    const options = (field.options || []).filter((o) => o.active !== false || String(o.value) === String(empty));
    return (
      <select id={id} className="catalog-form-select" value={empty} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose {field.label.toLowerCase()}…</option>
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>{o.label}{o.active === false ? ' (no longer offered)' : ''}</option>
        ))}
      </select>
    );
  }

  if (field.type === 'multiselect') {
    const selected = new Set((Array.isArray(value) ? value : value ? [value] : []).map(String));
    const options = (field.options || []).filter((o) => o.active !== false || selected.has(String(o.value)));
    const toggle = (optValue) => {
      const next = new Set(selected);
      if (next.has(String(optValue))) next.delete(String(optValue));
      else next.add(String(optValue));
      onChange(options.filter((o) => next.has(String(o.value))).map((o) => o.value));
    };
    return (
      <div className="catalog-check-list" id={id}>
        {options.map((o) => (
          <label key={String(o.value)} className={selected.has(String(o.value)) ? 'is-on' : ''}>
            <input type="checkbox" checked={selected.has(String(o.value))} onChange={() => toggle(o.value)} />
            {o.label}
          </label>
        ))}
        {activeOptions(field.options).length === 0 && <span className="catalog-muted">No options switched on.</span>}
      </div>
    );
  }

  if (field.type === 'lookup') {
    return (
      <select id={id} className="catalog-form-select" value={empty} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose {field.label.toLowerCase()}…</option>
        {lookupOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }

  if (field.type === 'boolean') {
    return (
      <label className="catalog-switch-label" htmlFor={id}>
        <input id={id} type="checkbox" checked={value === true || value === 'true'} onChange={(e) => onChange(e.target.checked)} />
        {value === true || value === 'true' ? 'Yes' : 'No'}
      </label>
    );
  }

  if (field.type === 'textarea') {
    return (
      <textarea id={id} className="catalog-form-textarea" placeholder={field.placeholder || ''} value={empty} onChange={(e) => onChange(e.target.value)} />
    );
  }

  const inputType = field.type === 'number' || field.type === 'currency' ? 'number' : field.type === 'date' ? 'date' : 'text';
  return (
    <input
      id={id}
      type={inputType}
      step={inputType === 'number' ? 'any' : undefined}
      className="catalog-form-input"
      placeholder={field.placeholder || ''}
      value={empty}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
