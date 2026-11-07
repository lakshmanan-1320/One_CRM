/**
 * frontend/src/features/catalog/pages/ProductDetailPage.jsx
 *
 * One product: summary, its type's details and where it sits in the
 * category tree.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, FolderTree, Layers, Package, Tag } from 'lucide-react';
import useCatalogStore from '../store/useCatalogStore';
import CatalogItemModal from '../components/CatalogItemModal';
import { canDo, fieldDisplay, fieldsForType, formatMoney, optionLabel } from '../catalogHelpers';
import '../catalog.css';

function Row({ label, children }) {
  return (
    <div className="catalog-detail-row">
      <span className="catalog-detail-label">{label}</span>
      <span className="catalog-detail-value">{children}</span>
    </div>
  );
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    product, isLoadingProduct, fetchProduct, settings, fetchSettings, categories, fetchCategories, lookupOptions, fetchLookupOptions,
  } = useCatalogStore();
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    fetchSettings();
    fetchCategories();
    fetchProduct(id);
  }, [id, fetchSettings, fetchCategories, fetchProduct]);

  const type = (settings.types || []).find((t) => t.type_id === product?.type_id) || null;
  const fields = useMemo(() => fieldsForType(settings, type), [settings, type]);

  useEffect(() => {
    fields.filter((f) => f.type === 'lookup' && f.source).forEach((f) => fetchLookupOptions(f.source));
  }, [fields, fetchLookupOptions]);
  const lookupLabels = useMemo(() => {
    const map = {};
    Object.entries(lookupOptions || {}).forEach(([source, opts]) => {
      map[source] = Object.fromEntries((opts || []).map((o) => [String(o.value), o.label]));
    });
    return map;
  }, [lookupOptions]);

  // Undergraduate › Engineering
  const categoryPath = useMemo(() => {
    if (!product?.category_id) return [];
    const byId = new Map((categories || []).map((c) => [c.category_id, c]));
    const path = [];
    let cursor = byId.get(product.category_id);
    while (cursor && path.length < 10) {
      path.unshift(cursor);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : null;
    }
    return path.length ? path : [{ category_id: product.category_id, name: product.category_name }];
  }, [product, categories]);

  if (isLoadingProduct && !product) return <div className="catalog-container"><div className="catalog-state-wrap">Loading…</div></div>;
  if (!product || product.item_id !== id) {
    return (
      <div className="catalog-container">
        <div className="catalog-state-wrap">
          <Package size={36} />
          <h3>Product not found</h3>
          <button type="button" className="btn-catalog-secondary" onClick={() => navigate('/module/catalog')}><ArrowLeft size={14} /> Back to products</button>
        </div>
      </div>
    );
  }

  const currency = product.currency || settings.currency;
  const close = () => {
    setEditOpen(false);
    fetchProduct(id);
  };

  return (
    <div className="catalog-container">
      <div className="catalog-header">
        <div>
          <button type="button" className="btn-catalog-secondary" style={{ marginBottom: '10px' }} onClick={() => navigate('/module/catalog')}>
            <ArrowLeft size={14} /> Back to products
          </button>
          <div className="catalog-title-wrap">
            <span className="catalog-eyebrow">{product.type_name || 'Product'}</span>
            <h1>{product.name}</h1>
            <p className="catalog-detail-meta">
              {product.code && <code className="catalog-code">{product.code}</code>}
              <span className={`catalog-status-btn ${product.status === 'active' ? 'active' : 'inactive'}`}>{product.status === 'active' ? 'Active' : 'Inactive'}</span>
            </p>
          </div>
        </div>
        {canDo(settings, 'products', 'edit') && product.status !== 'archived' && (
          <button type="button" className="btn-catalog-primary" onClick={() => setEditOpen(true)}><Edit2 size={15} /> Edit</button>
        )}
      </div>

      <div className="catalog-detail-grid">
        <div className="catalog-detail-col">
          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><Tag size={17} /> Overview</h3>
            <Row label="Product type">{product.type_name || '—'}</Row>
            <Row label="Category">
              {categoryPath.length
                ? categoryPath.map((c, i) => <span key={c.category_id}>{i > 0 && ' › '}{c.name}</span>)
                : 'No category'}
            </Row>
            <Row label="Base price">{formatMoney(product.base_price, currency)}</Row>
            <Row label="Billing">{optionLabel(settings.billing_types, product.billing_type) || '—'}</Row>
            <Row label="Tax">{optionLabel(settings.tax_rates, Number(product.tax_rate)) || `${Number(product.tax_rate) || 0}%`}</Row>
            {product.description && <Row label="Description">{product.description}</Row>}
          </section>

          {fields.length > 0 && (
            <section className="catalog-toolbar-card">
              <h3 className="catalog-section-title"><Layers size={17} /> {product.type_name || 'Product'} details</h3>
              {fields.map((f) => (
                <Row key={f.key} label={f.label}>{fieldDisplay(f, product.custom_fields?.[f.key], lookupLabels)}</Row>
              ))}
            </section>
          )}
        </div>

        <div className="catalog-detail-col">
          <section className="catalog-toolbar-card">
            <h3 className="catalog-section-title"><FolderTree size={17} /> Record</h3>
            <Row label="Added">{product.created_at ? new Date(product.created_at).toLocaleString() : '—'}</Row>
            <Row label="Last changed">{product.updated_at ? new Date(product.updated_at).toLocaleString() : '—'}</Row>
          </section>
        </div>
      </div>

      <CatalogItemModal isOpen={editOpen} onClose={close} item={product} />
    </div>
  );
}
