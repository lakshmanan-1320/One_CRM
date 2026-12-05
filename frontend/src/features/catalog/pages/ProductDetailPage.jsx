/**
 * frontend/src/features/catalog/pages/ProductDetailPage.jsx
 *
 * One product: summary, its type's details and where it sits in the
 * category tree.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Clock3, Edit2, FolderTree, Layers, Package, Tag } from 'lucide-react';
import useCatalogStore from '../store/useCatalogStore';
import CatalogItemModal from '../components/CatalogItemModal';
import { canDo, fieldDisplay, fieldsForType, formatMoney, optionLabel } from '../catalogHelpers';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import '../catalog.css';
import '../catalog-pages.css';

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

  if (isLoadingProduct && !product) return <div className="ui-page catalog-container"><div className="ui-card cg-state">Loading…</div></div>;
  if (!product || product.item_id !== id) {
    return (
      <div className="ui-page catalog-container">
        <div className="ui-card cg-state">
          <span className="cg-state-icon"><Package size={26} /></span>
          <h3>Product not found</h3>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => navigate('/module/catalog')}><ArrowLeft size={14} /> Back to products</button>
        </div>
      </div>
    );
  }

  const currency = product.currency || settings.currency;
  const close = () => {
    setEditOpen(false);
    fetchProduct(id);
  };
  const taxRate = Number(product.tax_rate) || 0;
  const gross = (Number(product.base_price) || 0) * (1 + taxRate / 100);
  const statusTone = product.status === 'active' ? 'ok' : product.status === 'archived' ? 'muted' : 'warn';

  return (
    <div className="ui-page catalog-container pd-page">
      <PageHeader
        crumbs={['Catalogue', product.type_name || 'Product', product.name]}
        title={product.name}
        subtitle={product.description || 'No description yet.'}
        icon={Package}
        actions={<>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => navigate('/module/catalog')}><ArrowLeft size={15} /> Back to products</button>
          {canDo(settings, 'products', 'edit') && product.status !== 'archived' && <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditOpen(true)}><Edit2 size={15} /> Edit</button>}
        </>}
      />

      <section className="ui-card pd-hero">
        <div className="pd-mark" aria-hidden="true">{(product.name || '?').slice(0, 2)}</div>
        <div className="pd-hero-text">
          <div className="pd-tags">
            {product.code && <code>{product.code}</code>}
            <StatusChip tone={statusTone} label={product.status === 'active' ? 'Active' : product.status === 'archived' ? 'Archived' : 'Inactive'} dot />
            <span className="cg-chip">{product.type_name || 'Product'}</span>
          </div>
          <nav className="pd-path" aria-label="Category path">
            <FolderTree size={14} />
            {categoryPath.length ? categoryPath.map((c, i) => <span key={c.category_id}>{i > 0 && <ChevronRight size={13} />}{c.name}</span>) : <span>No category</span>}
          </nav>
        </div>
        <div className="pd-price">
          <small>Base price</small>
          <b>{formatMoney(product.base_price, currency)}</b>
          <span>{optionLabel(settings.billing_types, product.billing_type) || 'Billing not set'} · {formatMoney(gross, currency)} incl. tax</span>
        </div>
      </section>

      <div className="pd-grid">
        <section className="ui-card pd-section">
          <h2><Tag size={16} /> Pricing & tax</h2>
          <dl className="pd-specs">
            <div><dt>Base price</dt><dd>{formatMoney(product.base_price, currency)}</dd></div>
            <div><dt>Billing</dt><dd>{optionLabel(settings.billing_types, product.billing_type) || '—'}</dd></div>
            <div><dt>Tax</dt><dd>{optionLabel(settings.tax_rates, taxRate) || `${taxRate}%`}</dd></div>
            <div><dt>Price incl. tax</dt><dd>{formatMoney(gross, currency)}</dd></div>
          </dl>
          {fields.length > 0 && <>
            <h2 className="pd-sub"><Layers size={16} /> {product.type_name || 'Product'} details</h2>
            <dl className="pd-specs">
              {fields.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{fieldDisplay(f, product.custom_fields?.[f.key], lookupLabels)}</dd></div>)}
            </dl>
          </>}
        </section>

        <aside className="ui-card pd-section pd-record">
          <h2><Clock3 size={16} /> Record</h2>
          <ol className="pd-timeline">
            <li><b>Last changed</b><span>{product.updated_at ? new Date(product.updated_at).toLocaleString() : '—'}</span></li>
            <li><b>Added</b><span>{product.created_at ? new Date(product.created_at).toLocaleString() : '—'}</span></li>
          </ol>
        </aside>
      </div>

      <CatalogItemModal isOpen={editOpen} onClose={close} item={product} />
    </div>
  );
}
