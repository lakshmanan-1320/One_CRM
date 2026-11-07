/**
 * frontend/src/features/catalog/components/OptionListEditor.jsx
 *
 * Edits a list of options: { value, label, active }.
 *  - Renaming changes only the label, so items that already use the option keep working.
 *  - "Off" hides an option from new items without deleting it.
 *  - numeric: values are numbers the user types (e.g. tax rates).
 */

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

export default function OptionListEditor({
  options = [],
  onChange,
  numeric = false,
  addLabel = 'Add option',
  labelPlaceholder = 'Option name',
  emptyText = 'No options yet.',
}) {
  const [draftLabel, setDraftLabel] = useState('');
  const [draftValue, setDraftValue] = useState('');
  const [error, setError] = useState('');

  const update = (index, patch) => {
    onChange(options.map((o, i) => {
      if (i !== index) return o;
      const next = { ...o, ...patch };
      // Options not saved yet keep their stored value in step with the name.
      if (!numeric && o._new && patch.label !== undefined) next.value = patch.label.trim();
      return next;
    }));
  };

  const move = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= options.length) return;
    const copy = [...options];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    onChange(copy);
  };

  const remove = (index) => {
    const opt = options[index];
    if (!opt._new && !window.confirm(`Delete "${opt.label}"? Items that already use it will show the old value. To hide it from new items only, switch it off instead.`)) return;
    onChange(options.filter((_, i) => i !== index));
  };

  const add = () => {
    setError('');
    const label = draftLabel.trim();
    if (!label) return;
    let value = label;
    if (numeric) {
      value = Number(draftValue);
      if (draftValue === '' || !Number.isFinite(value) || value < 0 || value > 100) {
        setError('Enter a number from 0 to 100.');
        return;
      }
    }
    if (options.some((o) => String(o.value).toLowerCase() === String(value).toLowerCase())) {
      setError('This option already exists.');
      return;
    }
    onChange([...options, { value, label, active: true, _new: true }]);
    setDraftLabel('');
    setDraftValue('');
  };

  return (
    <div className="catalog-option-editor">
      {options.length === 0 ? (
        <div className="catalog-muted" style={{ padding: '6px 0' }}>{emptyText}</div>
      ) : (
        options.map((opt, idx) => (
          <div key={`${opt.value}-${idx}`} className={`catalog-option-row ${opt.active === false ? 'is-off' : ''}`}>
            {numeric && <span className="catalog-option-value">{opt.value}%</span>}
            <input
              type="text"
              className="catalog-form-input"
              value={opt.label}
              maxLength={120}
              onChange={(e) => update(idx, { label: e.target.value })}
              aria-label="Option name"
            />
            <label className="catalog-option-toggle" title="Switch off to hide it from new items">
              <input
                type="checkbox"
                checked={opt.active !== false}
                onChange={(e) => update(idx, { active: e.target.checked })}
              />
              {opt.active === false ? 'Off' : 'On'}
            </label>
            <button type="button" className="btn-icon-action" onClick={() => move(idx, -1)} disabled={idx === 0} title="Move up">
              <ArrowUp size={13} />
            </button>
            <button type="button" className="btn-icon-action" onClick={() => move(idx, 1)} disabled={idx === options.length - 1} title="Move down">
              <ArrowDown size={13} />
            </button>
            <button type="button" className="btn-icon-action danger" onClick={() => remove(idx)} title="Delete">
              <Trash2 size={13} />
            </button>
          </div>
        ))
      )}

      <div className="catalog-option-row catalog-option-add">
        {numeric && (
          <input
            type="number"
            className="catalog-form-input catalog-option-number"
            placeholder="%"
            min="0"
            max="100"
            step="any"
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
          />
        )}
        <input
          type="text"
          className="catalog-form-input"
          placeholder={labelPlaceholder}
          value={draftLabel}
          maxLength={120}
          onChange={(e) => setDraftLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn-catalog-secondary" onClick={add} disabled={!draftLabel.trim()}>
          <Plus size={14} /> {addLabel}
        </button>
      </div>
      {error && <div className="catalog-field-error">{error}</div>}
    </div>
  );
}
