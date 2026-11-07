/**
 * frontend/src/features/catalog/components/CatalogSidePanel.jsx
 *
 * Left panel of the Products page: product types with their counts, then the
 * category tree for the chosen type with counts (sub-categories included).
 * Clicking an entry filters the list.
 */

import React, { useMemo } from 'react';
import { Boxes, Folder, FolderOpen, Layers } from 'lucide-react';
import { categoriesForType, categoryTotals, flattenCategoryTree } from '../catalogHelpers';

export default function CatalogSidePanel({ types = [], categories = [], typeId = '', categoryId = '', onTypeChange, onCategoryChange }) {
  const visibleTypes = types.filter((t) => t.is_active || t.item_count > 0);
  const totalProducts = visibleTypes.reduce((sum, t) => sum + (Number(t.item_count) || 0), 0);
  const typeCategories = useMemo(() => categoriesForType(categories, typeId), [categories, typeId]);
  const tree = useMemo(() => flattenCategoryTree(typeCategories), [typeCategories]);
  const totals = useMemo(() => categoryTotals(typeCategories), [typeCategories]);

  return (
    <aside className="catalog-side-panel" aria-label="Browse products">
      <div className="catalog-side-section">
        <div className="catalog-side-title"><Boxes size={14} /> Product types</div>
        <button type="button" className={`catalog-side-item ${!typeId ? 'active' : ''}`} onClick={() => onTypeChange('')}>
          <Layers size={14} /> <span>All products</span> <span className="catalog-side-count">{totalProducts}</span>
        </button>
        {visibleTypes.map((t) => (
          <button key={t.type_id} type="button" className={`catalog-side-item ${typeId === t.type_id ? 'active' : ''}`} onClick={() => onTypeChange(t.type_id)}>
            <span className="catalog-side-dot" /> <span>{t.name}{t.is_active ? '' : ' (off)'}</span> <span className="catalog-side-count">{t.item_count ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="catalog-side-section">
        <div className="catalog-side-title"><Folder size={14} /> Categories</div>
        <button type="button" className={`catalog-side-item ${!categoryId ? 'active' : ''}`} onClick={() => onCategoryChange('')}>
          <FolderOpen size={14} /> <span>All categories</span>
        </button>
        {tree.length === 0 && <p className="catalog-muted catalog-side-empty">No categories for this type.</p>}
        {tree.map((c) => (
          <button
            key={c.category_id}
            type="button"
            className={`catalog-side-item ${categoryId === c.category_id ? 'active' : ''}`}
            style={{ paddingLeft: `${10 + c.depth * 14}px` }}
            onClick={() => onCategoryChange(c.category_id)}
            title={c.name}
          >
            <Folder size={13} /> <span className="catalog-side-label">{c.name}</span> <span className="catalog-side-count">{totals.get(c.category_id) || 0}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
