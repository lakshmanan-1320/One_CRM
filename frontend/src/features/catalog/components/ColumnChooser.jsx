/**
 * frontend/src/features/catalog/components/ColumnChooser.jsx
 *
 * "Columns" button on the Products list: pick which extra fields show as
 * columns. The parent remembers the choice per product type.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Columns3 } from 'lucide-react';

export default function ColumnChooser({ fields = [], selected = [], onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggle = (key) => {
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };

  return (
    <div className="catalog-column-chooser" ref={ref}>
      <button type="button" className="btn-catalog-secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!fields.length}
        title={fields.length ? 'Choose extra columns' : 'Pick a product type to show its fields as columns'}>
        <Columns3 size={14} /> Columns{selected.length ? ` (${selected.length})` : ''}
      </button>
      {open && (
        <div className="catalog-column-menu" role="menu">
          <div className="catalog-column-menu-head">Show these fields</div>
          {fields.map((f) => (
            <label key={f.key} className="catalog-column-option">
              <input type="checkbox" checked={selected.includes(f.key)} onChange={() => toggle(f.key)} />
              {f.label}
            </label>
          ))}
          {selected.length > 0 && (
            <button type="button" className="catalog-link-btn" onClick={() => onChange([])}>Hide all extra columns</button>
          )}
        </div>
      )}
    </div>
  );
}
