/**
 * frontend/src/components/ui/Pagination.jsx
 *
 * Reusable, responsive pagination component for data tables and list views.
 * Supports page jumps, ellipsis truncation, page size selector, and responsive layout.
 */

import React, { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';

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

  // Compute item range text: "Showing 1–20 of 145 items"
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

  // Generate pagination buttons with smart ellipsis
  const pageNumbers = useMemo(() => {
    if (safeTotalPages <= 7) {
      return Array.from({ length: safeTotalPages }, (_, i) => i + 1);
    }

    if (safeCurrentPage <= 4) {
      return [1, 2, 3, 4, 5, 'ellipsis-right', safeTotalPages];
    }

    if (safeCurrentPage >= safeTotalPages - 3) {
      return [
        1,
        'ellipsis-left',
        safeTotalPages - 4,
        safeTotalPages - 3,
        safeTotalPages - 2,
        safeTotalPages - 1,
        safeTotalPages,
      ];
    }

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
        background: '#ffffff',
        borderTop: '1px solid #e2e8f0',
        color: '#475569',
        fontSize: '13.5px',
        ...style,
      }}
    >
      {/* Left side: Results Count & Rows Per Page */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: '500', color: '#64748b' }}>{rangeText}</span>

        {onLimitChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '13px', color: '#94a3b8' }}>Show:</span>
            <select
              value={safeLimit}
              onChange={handleLimitSelect}
              disabled={isLoading}
              style={{
                height: '32px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                padding: '0 8px',
                fontSize: '13px',
                fontWeight: '600',
                color: '#334155',
                background: '#ffffff',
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
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        {/* First Page */}
        <button
          type="button"
          onClick={() => handlePageClick(1)}
          disabled={safeCurrentPage <= 1 || isLoading}
          title="First Page"
          aria-label="First Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            border: '1px solid #e2e8f0',
            background: safeCurrentPage <= 1 ? '#f8fafc' : '#ffffff',
            color: safeCurrentPage <= 1 ? '#cbd5e1' : '#475569',
            cursor: safeCurrentPage <= 1 || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <ChevronsLeft size={16} />
        </button>

        {/* Previous Page */}
        <button
          type="button"
          onClick={() => handlePageClick(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1 || isLoading}
          title="Previous Page"
          aria-label="Previous Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            border: '1px solid #e2e8f0',
            background: safeCurrentPage <= 1 ? '#f8fafc' : '#ffffff',
            color: safeCurrentPage <= 1 ? '#cbd5e1' : '#475569',
            cursor: safeCurrentPage <= 1 || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <ChevronLeft size={16} />
        </button>

        {/* Page Number Buttons */}
        {pageNumbers.map((item, idx) => {
          if (typeof item === 'string') {
            return (
              <span
                key={`ellipsis-${idx}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '28px',
                  height: '32px',
                  color: '#94a3b8',
                  fontSize: '13px',
                }}
              >
                …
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
                padding: '0 6px',
                borderRadius: '6px',
                border: isActive ? '1px solid #f26b38' : '1px solid #e2e8f0',
                background: isActive ? 'var(--accent, #f26b38)' : '#ffffff',
                color: isActive ? '#ffffff' : '#334155',
                fontWeight: isActive ? '700' : '500',
                fontSize: '13px',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                transition: 'all 0.15s ease',
                boxShadow: isActive ? '0 2px 6px rgba(242, 107, 56, 0.25)' : 'none',
              }}
            >
              {item}
            </button>
          );
        })}

        {/* Next Page */}
        <button
          type="button"
          onClick={() => handlePageClick(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= safeTotalPages || isLoading}
          title="Next Page"
          aria-label="Next Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            border: '1px solid #e2e8f0',
            background: safeCurrentPage >= safeTotalPages ? '#f8fafc' : '#ffffff',
            color: safeCurrentPage >= safeTotalPages ? '#cbd5e1' : '#475569',
            cursor: safeCurrentPage >= safeTotalPages || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <ChevronRight size={16} />
        </button>

        {/* Last Page */}
        <button
          type="button"
          onClick={() => handlePageClick(safeTotalPages)}
          disabled={safeCurrentPage >= safeTotalPages || isLoading}
          title="Last Page"
          aria-label="Last Page"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '6px',
            border: '1px solid #e2e8f0',
            background: safeCurrentPage >= safeTotalPages ? '#f8fafc' : '#ffffff',
            color: safeCurrentPage >= safeTotalPages ? '#cbd5e1' : '#475569',
            cursor: safeCurrentPage >= safeTotalPages || isLoading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <ChevronsRight size={16} />
        </button>
      </div>
    </div>
  );
}
