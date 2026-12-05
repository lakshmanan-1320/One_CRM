/**
 * frontend/src/pages/platform/tickets/components/TicketClassification.jsx
 *
 * Handles the Needs Review banner and ticket classification / reclassification form.
 */

import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

export function TicketClassification({
  activeTicket,
  isSuperAdmin,
  showAdminActions = true,
  isEditingClassification,
  setIsEditingClassification,
  classifyCategoryId,
  setClassifyCategoryId,
  classifySubCategoryId,
  setClassifySubCategoryId,
  availableCategories = [],
  modalAvailableSubCategories = [],
  selectedModalCategory,
  selectedModalSubCategory,
  isClassifying,
  onSaveClassification,
}) {
  if (!activeTicket) return null;

  // Managers classify Needs Review tickets into their own departments only (server enforces this too).
  const limitToOwnDepartments = activeTicket.needs_triage && !isSuperAdmin;
  const categoryOptions = limitToOwnDepartments
    ? availableCategories.filter((c) => c.can_claim !== false)
    : availableCategories;

  return (
    <>
      {/* Needs Review Banner (for users who cannot classify, i.e. agents) */}
      {activeTicket.needs_triage && !showAdminActions && (
        <div
          style={{
            background: 'var(--pa-warn-bg, #fffbeb)',
            border: '1px solid var(--pa-warn-line, #fde68a)',
            borderRadius: '10px',
            padding: '14px 18px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: 'var(--pa-warn, #92400e)',
            fontSize: '14px',
          }}
        >
          <AlertTriangle size={20} color="#d97706" style={{ flexShrink: 0 }} />
          <span>
            This ticket was submitted under <strong>Other / Not Listed</strong> and is awaiting classification by a manager or Super Admin.
          </span>
        </div>
      )}

      {/* Needs Review Banner & Classification Section (Super Admin only) */}
      {showAdminActions && activeTicket.status !== 'CLOSED' && (activeTicket.needs_triage || isEditingClassification) && (
        <div>
          {/* Banner: Only for unclassified tickets */}
          {activeTicket.needs_triage && (
            <div
              style={{
                background: 'var(--pa-warn-bg, #fffbeb)',
                border: '1px solid var(--pa-warn-line, #fde68a)',
                borderRadius: '10px',
                padding: '14px 18px',
                marginBottom: '20px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                color: 'var(--pa-warn, #92400e)',
                fontSize: '14px',
              }}
            >
              <AlertTriangle size={20} color="#d97706" style={{ flexShrink: 0 }} />
              <span>
                This ticket was submitted under <strong>Other / Not Listed</strong>. Please review and classify the issue.
              </span>
            </div>
          )}

          {/* Classification / Reclassification Form Box */}
          <div
            style={{
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              borderRadius: '12px',
              padding: '20px',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                  {activeTicket.needs_triage ? 'Classify Support Issue' : 'Reclassify Ticket & Department'}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                  {activeTicket.needs_triage
                    ? limitToOwnDepartments
                      ? 'Pick a category from your own departments to take this ticket into your team. If it belongs to another department, leave it for Super Admin.'
                      : 'Assign a Category to route this unclassified ticket to its designated department.'
                    : 'Select the updated Category. Assigned department and priority will be re-derived automatically.'}
                </p>
              </div>
              {!activeTicket.needs_triage && (
                <button
                  type="button"
                  onClick={() => setIsEditingClassification(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--pa-text-3, #64748b)',
                    padding: '4px',
                  }}
                  title="Cancel reclassification"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '16px',
                marginBottom: '16px',
              }}
            >
              <div>
                <label
                  htmlFor="select-classify-category"
                  style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}
                >
                  Category <span style={{ color: 'var(--pa-bad, #ef4444)' }}>*</span>
                </label>
                <select
                  id="select-classify-category"
                  value={classifyCategoryId}
                  onChange={(e) => {
                    setClassifyCategoryId(e.target.value);
                    setClassifySubCategoryId('');
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    fontSize: '13px',
                    background: 'var(--pa-surface-1, #ffffff)',
                    outline: 'none',
                  }}
                >
                  <option value="">Select Category...</option>
                  {categoryOptions.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.category_name} ({c.department_name || 'Dept'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-classify-subcategory"
                  style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}
                >
                  Sub-Category <span style={{ fontSize: '12px', fontWeight: '400', color: 'var(--pa-text-3, #64748b)' }}>(Optional)</span>
                </label>
                <select
                  id="select-classify-subcategory"
                  value={classifySubCategoryId}
                  onChange={(e) => setClassifySubCategoryId(e.target.value)}
                  disabled={!classifyCategoryId || modalAvailableSubCategories.length === 0}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    fontSize: '13px',
                    background: !classifyCategoryId ? 'var(--pa-fill-2, #f1f5f9)' : 'var(--pa-surface-1, #ffffff)',
                    outline: 'none',
                    cursor: !classifyCategoryId ? 'not-allowed' : 'pointer',
                  }}
                >
                  <option value="">
                    {!classifyCategoryId
                      ? 'First select category'
                      : modalAvailableSubCategories.length === 0
                      ? 'No sub-categories available'
                      : 'Select Specific Sub-Category'}
                  </option>
                  {modalAvailableSubCategories.map((s) => (
                    <option key={s.category_id} value={s.category_id}>
                      {s.category_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Derivation summary preview */}
            {selectedModalCategory && (
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '12px 16px',
                  marginBottom: '16px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '24px',
                  fontSize: '13px',
                }}
              >
                <div>
                  <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Derived Department: </span>
                  <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{selectedModalCategory.department_name}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Derived Priority: </span>
                  <strong style={{ color: 'var(--pa-text-1, #0f172a)', textTransform: 'capitalize' }}>
                    {selectedModalSubCategory?.default_priority || selectedModalCategory.default_priority || 'medium'}
                  </strong>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                type="button"
                id="btn-save-classification"
                onClick={onSaveClassification}
                disabled={!classifyCategoryId || isClassifying}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 22px',
                  borderRadius: '8px',
                  background: 'var(--accent, #f26b38)',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: !classifyCategoryId || isClassifying ? 'not-allowed' : 'pointer',
                  opacity: !classifyCategoryId || isClassifying ? 0.6 : 1,
                  boxShadow: '0 2px 8px rgba(242, 107, 56, 0.25)',
                }}
              >
                {isClassifying ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                <span>{activeTicket.needs_triage ? 'Save Classification' : 'Update Classification'}</span>
              </button>

              {!activeTicket.needs_triage && (
                <button
                  type="button"
                  onClick={() => setIsEditingClassification(false)}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '8px',
                    background: 'var(--pa-fill-2, #f1f5f9)',
                    color: 'var(--pa-text-2, #475569)',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default TicketClassification;
