/**
 * frontend/src/features/catalog/components/CatalogFilters.jsx
 *
 * Filters from the fields marked "Use as filter" (Catalogue Settings).
 * Dropdown / linked list / yes-no: pick a value; multi-choice: contains;
 * number: from–to; text: contains the words. Values go to the list as
 * cf_<key> (and cf_<key>_min / _max) query parameters.
 */

import React, { useEffect, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { activeOptions } from '../catalogHelpers';

/** Text and number inputs apply when you leave the box or press Enter. */
function DeferredInput({ value, onCommit, ...props }) {
  const [draft, setDraft] = useState(value || '');
  useEffect(() => setDraft(value || ''), [value]);
  const commit = () => { if ((draft || '') !== (value || '')) onCommit(draft); };
  return (
    <input
      {...props}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
    />
  );
}

export default function CatalogFilters({ fields = [], filters = {}, onChange, lookupOptions = {} }) {
  if (!fields.length) return null;
  const active = Object.entries(filters).some(([k, v]) => k.startsWith('cf_') && v !== '' && v !== undefined && v !== null);
  const set = (param, value) => onChange({ [param]: value });
  const clearAll = () => onChange(Object.fromEntries(Object.keys(filters).filter((k) => k.startsWith('cf_')).map((k) => [k, ''])));

  return (
    <div className="catalog-filters" role="group" aria-label="Filters">
      <span className="catalog-filters-title"><Filter size={13} /> Filters</span>
      {fields.map((f) => {
        const param = `cf_${f.key}`;
        if (f.type === 'number' || f.type === 'currency') {
          return (
            <div key={f.key} className="catalog-filter-range">
              <span>{f.label}</span>
              <DeferredInput type="number" className="catalog-filter-input" placeholder="From" aria-label={`${f.label} from`}
                value={filters[`${param}_min`]} onCommit={(v) => set(`${param}_min`, v)} />
              <DeferredInput type="number" className="catalog-filter-input" placeholder="To" aria-label={`${f.label} to`}
                value={filters[`${param}_max`]} onCommit={(v) => set(`${param}_max`, v)} />
            </div>
          );
        }
        if (f.type === 'boolean') {
          return (
            <select key={f.key} className="catalog-select catalog-filter-select" aria-label={f.label} value={filters[param] || ''} onChange={(e) => set(param, e.target.value)}>
              <option value="">{f.label}: any</option>
              <option value="true">{f.label}: Yes</option>
              <option value="false">{f.label}: No</option>
            </select>
          );
        }
        if (f.type === 'select' || f.type === 'multiselect' || f.type === 'lookup') {
          const options = f.type === 'lookup' ? (lookupOptions[f.source] || []) : activeOptions(f.options);
          return (
            <select key={f.key} className="catalog-select catalog-filter-select" aria-label={f.label} value={filters[param] || ''} onChange={(e) => set(param, e.target.value)}>
              <option value="">{f.label}: any</option>
              {options.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
            </select>
          );
        }
        return (
          <DeferredInput key={f.key} type={f.type === 'date' ? 'date' : 'text'} className="catalog-filter-input catalog-filter-text"
            placeholder={f.label} aria-label={f.label} value={filters[param]} onCommit={(v) => set(param, v)} />
        );
      })}
      {active && (
        <button type="button" className="catalog-link-btn catalog-filters-clear" onClick={clearAll}><X size={12} /> Clear filters</button>
      )}
    </div>
  );
}
