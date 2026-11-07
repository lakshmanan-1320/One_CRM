/**
 * frontend/src/features/catalog/components/CategoryTreeSelect.jsx
 *
 * Category dropdown that shows sub-categories indented under their parent.
 */

import React, { useMemo } from 'react';
import { flattenCategoryTree } from '../catalogHelpers';

export default function CategoryTreeSelect({
  categories = [],
  value = '',
  onChange,
  emptyLabel = 'No category',
  excludeIds = null,
  className = 'catalog-form-select',
  name,
  id,
}) {
  const rows = useMemo(() => flattenCategoryTree(categories), [categories]);

  return (
    <select id={id} name={name} className={className} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{emptyLabel}</option>
      {rows
        .filter((c) => !excludeIds || !excludeIds.has(c.category_id))
        .map((c) => (
          <option key={c.category_id} value={c.category_id} disabled={c.is_active === false && c.category_id !== value}>
            {`${'   '.repeat(c.depth)}${c.depth ? '└ ' : ''}${c.name}${c.is_active === false ? ' (off)' : ''}`}
          </option>
        ))}
    </select>
  );
}
