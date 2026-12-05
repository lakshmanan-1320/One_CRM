/**
 * frontend/src/components/ui/Pagination.jsx
 *
 * Clean, modern, reusable pagination component for data tables and list views.
 * Supports smart ellipsis windowing, page size selector, and responsive layout.
 */

import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalItems,
  limit = 20,
  onPageChange,
  onLimitChange,
  limitOptions = [10, 20, 50, 100],
  isLoading = false,
  className = '',
  style = {},
}) {
  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  const safeCurrentPage = Math.min(Math.max(1, Number(currentPage) || 1), safeTotalPages);
  const safeLimit = Number(limit) || 20;

  // Compute item range text: "Showing 1–10 of 62 items"
  const rangeText = useMemo(() => {
    if (typeof totalItems !== 'number' || isNaN(totalItems)) {
      return `Page ${safeCurrentPage} of ${safeTotalPages}`;
    }
    if (totalItems <= 0) {
      return '0 items';
    }
    const start = (safeCurrentPage - 1) * safeLimit + 1;
    const end = Math.min(safeCurrentPage * safeLimit, totalItems);
    return `Showing ${start}–${end} of ${totalItems} items`;
  }, [totalItems, safeCurrentPage, safeLimit, safeTotalPages]);

  // Clean, modern page numbers (at most 5 visible items with smart ellipsis)
  const pageNumbers = useMemo(() => {
    if (safeTotalPages <= 5) {
      return Array.from({ length: safeTotalPages }, (_, i) => i + 1);
    }

    // Near start (pages 1 to 3)
    if (safeCurrentPage <= 3) {
      return [1, 2, 3, 'ellipsis-right', safeTotalPages];
    }

    // Near end
    if (safeCurrentPage >= safeTotalPages - 2) {
      return [1, 'ellipsis-left', safeTotalPages - 2, safeTotalPages - 1, safeTotalPages];
    }

    // Middle window
    return [
      1,
      'ellipsis-left',
      safeCurrentPage - 1,
      safeCurrentPage,
      safeCurrentPage + 1,
      'ellipsis-right',
      safeTotalPages,
    ];
  }, [safeTotalPages, safeCurrentPage]);

  const handlePageClick = (page) => {
    if (isLoading || page === safeCurrentPage || page < 1 || page > safeTotalPages) return;
    onPageChange?.(page);
  };

  const handleLimitSelect = (e) => {
    const newLimit = parseInt(e.target.value, 10);
    if (!isNaN(newLimit) && onLimitChange) {
      onLimitChange(newLimit);
    }
  };

  return (
    <div
      className={`pagination-container ${className}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '14px 20px',
        background: 'var(--pa-surface-1, #ffffff)',
        borderTop: '1px solid var(--pa-line-2, #e2e8f0)',
        color: 'var(--pa-text-2, #475569)',
        fontSize: '13.5px',
        ...style,
      }}
    >
      {/* Left side: Results Count & Rows Per Page */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: '500', color: 'var(--pa-text-3, #64748b)' }}>{rangeText}</span>

        {onLimitChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', color: 'var(--pa-text-4, #94a3b8)' }}>Show:</span>
            <select
              value={safeLimit}
              onChange={handleLimitSelect}
              disabled={isLoading}
              style={{
                height: '32px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                padding: '0 10px',
                fontSize: '13px',
                fontWeight: '600',
                color: 'var(--pa-text-2, #334155)',
                background: 'var(--pa-surface-1, #ffffff)',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                outline: 'none',
              }}
              aria-label="Rows per page"
            >
              {limitOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / page
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Right side: Navigation Buttons */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {/* Previous Page Button */}
        <button
          type="button"
          onClick={() => handlePageClick(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1 || isLoading}
          title="Previous Page"
          aria-label="Previous Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '0 10px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            background: safeCurrentPage <= 1 ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
            color: safeCurrentPage <= 1 ? 'var(--pa-text-4, #cbd5e1)' : 'var(--pa-text-2, #334155)',
            fontSize: '12.5px',
            fontWeight: '600',
            cursor: safeCurrentPage <= 1 || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <ChevronLeft size={15} />
          <span>Prev</span>
        </button>

        {/* Page Number Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {pageNumbers.map((item, idx) => {
            if (typeof item === 'string') {
              return (
                <span
                  key={`ellipsis-${idx}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: '24px',
                    height: '32px',
                    color: 'var(--pa-text-4, #94a3b8)',
                    fontSize: '13px',
                    userSelect: 'none',
                  }}
                >
                  •••
                </span>
              );
            }

            const isActive = item === safeCurrentPage;
            return (
              <button
                key={item}
                type="button"
                onClick={() => handlePageClick(item)}
                disabled={isLoading}
                aria-current={isActive ? 'page' : undefined}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '32px',
                  height: '32px',
                  padding: '0 8px',
                  borderRadius: '8px',
                  border: 'none',
                  background: isActive ? 'var(--accent, #f26b38)' : 'transparent',
                  color: isActive ? '#ffffff' : 'var(--pa-text-2, #475569)',
                  fontWeight: isActive ? '700' : '600',
                  fontSize: '13px',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: isActive ? '0 2px 6px rgba(242, 107, 56, 0.3)' : 'none',
                }}
                onMouseEnter={(e) => {
                  if (!isActive && !isLoading) {
                    e.currentTarget.style.background = 'var(--pa-fill-2, #f1f5f9)';
                    e.currentTarget.style.color = 'var(--pa-text-1, #0f172a)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive && !isLoading) {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = 'var(--pa-text-2, #475569)';
                  }
                }}
              >
                {item}
              </button>
            );
          })}
        </div>

        {/* Next Page Button */}
        <button
          type="button"
          onClick={() => handlePageClick(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= safeTotalPages || isLoading}
          title="Next Page"
          aria-label="Next Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '0 10px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            background: safeCurrentPage >= safeTotalPages ? 'var(--pa-fill-1, #f8fafc)' : 'var(--pa-surface-1, #ffffff)',
            color: safeCurrentPage >= safeTotalPages ? 'var(--pa-text-4, #cbd5e1)' : 'var(--pa-text-2, #334155)',
            fontSize: '12.5px',
            fontWeight: '600',
            cursor: safeCurrentPage >= safeTotalPages || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span>Next</span>
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}
