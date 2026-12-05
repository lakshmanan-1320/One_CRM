/**
 * frontend/src/features/catalog/components/LeadInterestedItemsPicker.jsx
 *
 * Plug-and-Play Autocomplete Multi-Selector for Leads and Deals.
 * Allows sales reps, telecallers, and counselors to tag which courses,
 * products, or treatments a prospective customer is interested in.
 */

import React, { useState, useEffect } from 'react';
import { Package, Plus, X, Search, Check, Loader2 } from 'lucide-react';
import catalogService from '../services/catalogService';
import { formatMoney } from '../catalogHelpers';

export default function LeadInterestedItemsPicker({ leadId, readOnly = false }) {
  const [leadItems, setLeadItems] = useState([]);
  const [availableItems, setAvailableItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [itemSingular, setItemSingular] = useState('Item');

  const loadData = async () => {
    if (!leadId) return;
    try {
      setLoading(true);
      const [linked, resItems, settings] = await Promise.all([
        catalogService.getLeadItems(leadId),
        catalogService.getItems({ status: 'active', limit: 100 }),
        catalogService.getSettings(),
      ]);
      setLeadItems(Array.isArray(linked) ? linked : []);
      setAvailableItems(resItems?.items || []);
      if (settings?.item_singular) {
        setItemSingular(settings.item_singular);
      }
    } catch (err) {
      console.warn('[LeadInterestedItemsPicker] Failed to load data:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [leadId]);

  const handleAddItem = async (item) => {
    try {
      await catalogService.linkLeadItem(leadId, {
        itemId: item.item_id,
        quantity: 1,
        quotedPrice: item.base_price,
      });
      setIsDropdownOpen(false);
      setSearch('');
      await loadData();
    } catch (err) {
      alert(err.message || 'Failed to attach item to lead');
    }
  };

  const handleRemoveItem = async (itemId) => {
    try {
      await catalogService.unlinkLeadItem(leadId, itemId);
      setLeadItems((prev) => prev.filter((i) => i.item_id !== itemId));
    } catch (err) {
      alert(err.message || 'Failed to remove item');
    }
  };

  const linkedIds = new Set(leadItems.map((i) => i.item_id));
  const filteredAvailable = availableItems.filter(
    (item) =>
      !linkedIds.has(item.item_id) &&
      (item.name.toLowerCase().includes(search.toLowerCase()) ||
        (item.code && item.code.toLowerCase().includes(search.toLowerCase())) ||
        (item.category_name && item.category_name.toLowerCase().includes(search.toLowerCase())))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--pa-text-2, #475569)', textTransform: 'uppercase' }}>
          Interested {itemSingular}s ({leadItems.length})
        </label>
        {loading && <Loader2 size={13} className="animate-spin" color="#f26b38" />}
      </div>

      {/* Selected Items Chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {leadItems.length === 0 && !loading && (
          <span style={{ fontSize: '12.5px', color: 'var(--pa-text-4, #94a3b8)', fontStyle: 'italic' }}>
            No {itemSingular.toLowerCase()}s linked yet.
          </span>
        )}

        {leadItems.map((item) => (
          <div
            key={item.item_id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 8px 3px 10px',
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-3, #cbd5e1)',
              borderRadius: '20px',
              fontSize: '12px',
              color: 'var(--pa-text-1, #0f172a)',
              fontWeight: 500,
            }}
          >
            <Package size={12} color="#f26b38" />
            <span>{item.item_name}</span>
            {item.category_name && (
              <span
                style={{
                  fontSize: '10px',
                  background: 'var(--pa-fill-3, #e2e8f0)',
                  color: 'var(--pa-text-2, #475569)',
                  padding: '1px 5px',
                  borderRadius: '10px',
                }}
              >
                {item.category_name}
              </span>
            )}
            {item.quoted_price !== null && (
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--pa-ok, #059669)' }}>
                {formatMoney(item.quoted_price, item.currency)}
              </span>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => handleRemoveItem(item.item_id)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '1px',
                  cursor: 'pointer',
                  color: 'var(--pa-text-4, #94a3b8)',
                  display: 'flex',
                  alignItems: 'center',
                }}
                title="Remove"
              >
                <X size={12} />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Dropdown Selector */}
      {!readOnly && (
        <div style={{ position: 'relative', marginTop: '4px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: '1px solid var(--pa-line-3, #cbd5e1)',
              borderRadius: '8px',
              padding: '6px 10px',
              background: 'var(--pa-surface-1, #ffffff)',
            }}
          >
            <Search size={14} color="#94a3b8" />
            <input
              type="text"
              placeholder={`Search and add ${itemSingular.toLowerCase()}...`}
              value={search}
              onFocus={() => setIsDropdownOpen(true)}
              onChange={(e) => {
                setSearch(e.target.value);
                setIsDropdownOpen(true);
              }}
              style={{
                border: 'none',
                outline: 'none',
                width: '100%',
                fontSize: '12.5px',
                color: 'var(--pa-text-1, #0f172a)',
              }}
            />
          </div>

          {isDropdownOpen && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                marginTop: '4px',
                background: 'var(--pa-surface-1, #ffffff)',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                borderRadius: '8px',
                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
                maxHeight: '220px',
                overflowY: 'auto',
                zIndex: 50,
              }}
            >
              {filteredAvailable.length === 0 ? (
                <div style={{ padding: '10px 14px', fontSize: '12px', color: 'var(--pa-text-4, #94a3b8)' }}>
                  No matching items found.
                </div>
              ) : (
                filteredAvailable.map((item) => (
                  <div
                    key={item.item_id}
                    onClick={() => handleAddItem(item)}
                    style={{
                      padding: '8px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
                      fontSize: '12.5px',
                      transition: 'background 0.12s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <div>
                      <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{item.name}</strong>
                      {item.code && (
                        <span style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', marginLeft: '6px' }}>
                          ({item.code})
                        </span>
                      )}
                      {item.category_name && (
                        <span
                          style={{
                            marginLeft: '6px',
                            fontSize: '10px',
                            background: 'var(--pa-fill-2, #f1f5f9)',
                            color: 'var(--pa-text-2, #475569)',
                            padding: '1px 5px',
                            borderRadius: '4px',
                          }}
                        >
                          {item.category_name}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--pa-ok, #059669)' }}>
                      {formatMoney(item.base_price, item.currency)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

