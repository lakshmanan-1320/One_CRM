/**
 * frontend/src/pages/platform/ticket-categories/CategoryModal.jsx
 *
 * Modal for creating and editing ticket categories and sub-categories.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  FolderTree,
  CornerDownRight,
  AlertCircle,
  Loader2,
  Flag,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useTicketCategoryStore } from '../../../features/ticket-categories/store/useTicketCategoryStore';

const PRIORITIES = [
  { value: 'low', label: 'Low', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  { value: 'medium', label: 'Medium', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  { value: 'high', label: 'High', color: 'var(--pa-accent-fg, #ea580c)', bg: 'var(--pa-accent-tint, #fff7ed)', border: 'var(--pa-accent-line, #fed7aa)' },
  { value: 'urgent', label: 'Urgent', color: 'var(--pa-bad, #dc2626)', bg: 'var(--pa-bad-bg, #fef2f2)', border: 'var(--pa-bad-line, #fecaca)' },
];

export default function CategoryModal({
  isOpen,
  onClose,
  editingCategory = null,
  initialParent = null,
  initialDepartmentId = null,
}) {
  const {
    departments,
    parentCategories,
    isLoadingParents,
    isSubmitting,
    fieldErrors,
    createCategory,
    updateCategory,
    fetchParentsForDepartment,
    clearErrors,
  } = useTicketCategoryStore();

  const isEditing = Boolean(editingCategory);

  // Form State
  const [formData, setFormData] = useState({
    department_id: '',
    parent_category_id: null,
    category_name: '',
    category_code: '',
    description: '',
    default_priority: 'medium',
    is_active: true,
    sort_order: 0,
  });

  const [categoryType, setCategoryType] = useState('parent'); // 'parent' | 'sub'
  const [isAutoCode, setIsAutoCode] = useState(true);
  const [localErrors, setLocalErrors] = useState({});

  // Initialize or reset form when modal opens
  useEffect(() => {
    if (!isOpen) return;

    clearErrors();
    setLocalErrors({});

    if (editingCategory) {
      const isSub = Boolean(editingCategory.parent_category_id);
      setCategoryType(isSub ? 'sub' : 'parent');
      setFormData({
        department_id: editingCategory.department_id || '',
        parent_category_id: editingCategory.parent_category_id || null,
        category_name: editingCategory.category_name || '',
        category_code: editingCategory.category_code || '',
        description: editingCategory.description || '',
        default_priority: editingCategory.default_priority || 'medium',
        is_active: editingCategory.is_active !== false,
        sort_order: Number(editingCategory.sort_order || 0),
      });
      setIsAutoCode(false);

      if (editingCategory.department_id) {
        fetchParentsForDepartment(editingCategory.department_id);
      }
    } else if (initialParent) {
      // "+ Add Sub-Category" clicked from a parent category card
      setCategoryType('sub');
      setFormData({
        department_id: initialParent.department_id || '',
        parent_category_id: initialParent.category_id || null,
        category_name: '',
        category_code: '',
        description: '',
        default_priority: initialParent.default_priority || 'medium',
        is_active: true,
        sort_order: 0,
      });
      setIsAutoCode(true);

      if (initialParent.department_id) {
        fetchParentsForDepartment(initialParent.department_id);
      }
    } else {
      // New top-level category
      const defaultDept = initialDepartmentId || (departments[0]?.department_id || '');
      setCategoryType('parent');
      setFormData({
        department_id: defaultDept,
        parent_category_id: null,
        category_name: '',
        category_code: '',
        description: '',
        default_priority: 'medium',
        is_active: true,
        sort_order: 0,
      });
      setIsAutoCode(true);

      if (defaultDept) {
        fetchParentsForDepartment(defaultDept);
      }
    }
  }, [isOpen, editingCategory, initialParent, initialDepartmentId, departments, clearErrors, fetchParentsForDepartment]);

  // Handle department change
  const handleDepartmentChange = (deptId) => {
    setFormData((prev) => ({
      ...prev,
      department_id: deptId,
      parent_category_id: null, // Reset parent category when department changes
    }));
    fetchParentsForDepartment(deptId);
  };

  // Auto-generate code from name
  const handleNameChange = (e) => {
    const name = e.target.value;
    setFormData((prev) => {
      const next = { ...prev, category_name: name };
      if (!isEditing && isAutoCode) {
        next.category_code = name
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '');
      }
      return next;
    });

    if (localErrors.category_name) {
      setLocalErrors((prev) => ({ ...prev, category_name: null }));
    }
  };

  const handleCodeChange = (e) => {
    setIsAutoCode(false);
    const code = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setFormData((prev) => ({ ...prev, category_code: code }));

    if (localErrors.category_code) {
      setLocalErrors((prev) => ({ ...prev, category_code: null }));
    }
  };

  const validateLocalForm = () => {
    const errors = {};

    if (!formData.department_id) {
      errors.department_id = 'Department is required.';
    }

    if (categoryType === 'sub' && !formData.parent_category_id) {
      errors.parent_category_id = 'Parent category is required for sub-categories.';
    }

    if (!formData.category_name || !formData.category_name.trim()) {
      errors.category_name = 'Category name is required.';
    } else if (formData.category_name.trim().length < 2) {
      errors.category_name = 'Category name must be at least 2 characters.';
    }

    if (!formData.category_code || !formData.category_code.trim()) {
      errors.category_code = 'Category code is required.';
    } else if (formData.category_code.trim().length < 2) {
      errors.category_code = 'Category code must be at least 2 characters.';
    } else if (!/^[a-z0-9_-]+$/.test(formData.category_code.trim())) {
      errors.category_code = 'Only lowercase letters, numbers, hyphens, and underscores are allowed.';
    }

    if (formData.description && formData.description.length > 500) {
      errors.description = 'Description cannot exceed 500 characters.';
    }

    setLocalErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateLocalForm()) return;

    const payload = {
      department_id: formData.department_id,
      parent_category_id: categoryType === 'sub' ? formData.parent_category_id : null,
      category_name: formData.category_name.trim(),
      category_code: formData.category_code.trim(),
      description: formData.description.trim() || null,
      default_priority: formData.default_priority,
      is_active: formData.is_active,
      sort_order: parseInt(formData.sort_order, 10) || 0,
    };

    if (isEditing) {
      const res = await updateCategory(editingCategory.category_id, payload);
      if (res.success) {
        toast.success(`Category "${res.data.category_name}" updated successfully.`);
        onClose();
      } else {
        toast.error(res.error || 'Failed to update category.');
      }
    } else {
      const res = await createCategory(payload);
      if (res.success) {
        toast.success(`Category "${res.data.category_name}" created successfully.`);
        onClose();
      } else {
        toast.error(res.error || 'Failed to create category.');
      }
    }
  };

  if (!isOpen) return null;

  // Filter available parents to exclude self if editing
  const filteredParents = parentCategories.filter(
    (p) => !editingCategory || p.category_id !== editingCategory.category_id
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        animation: 'fadeIn 0.15s ease',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--pa-surface-1, #ffffff)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '620px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--pa-surface-1, #ffffff)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: categoryType === 'sub' ? 'var(--pa-ok-bg, #f0fdf4)' : 'var(--pa-accent-tint, #eff6ff)',
                color: categoryType === 'sub' ? 'var(--pa-ok, #16a34a)' : 'var(--pa-accent-fg, #2563eb)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {categoryType === 'sub' ? <CornerDownRight size={20} /> : <FolderTree size={20} />}
            </div>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '18px',
                  fontWeight: '700',
                  color: 'var(--pa-text-1, #0f172a)',
                }}
              >
                {isEditing
                  ? `Edit ${categoryType === 'sub' ? 'Sub-Category' : 'Category'}`
                  : `New ${categoryType === 'sub' ? 'Sub-Category' : 'Ticket Category'}`}
              </h2>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
                {categoryType === 'sub'
                  ? 'Configure a secondary issue classification under a parent category'
                  : 'Configure a primary ticket category for a department'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              padding: '6px',
              borderRadius: '8px',
              border: 'none',
              background: 'var(--pa-fill-2, #f1f5f9)',
              color: 'var(--pa-text-3, #64748b)',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body / Form */}
        <form
          onSubmit={handleSubmit}
          style={{
            padding: '24px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {/* Category Type Switcher (only when creating) */}
          {!isEditing && (
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '8px' }}>
                Classification Level
              </label>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '10px',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setCategoryType('parent');
                    setFormData((prev) => ({ ...prev, parent_category_id: null }));
                  }}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: categoryType === 'parent' ? '2px solid var(--pa-accent, #2563eb)' : '1px solid var(--pa-line-2, #e2e8f0)',
                    background: categoryType === 'parent' ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-surface-1, #ffffff)',
                    color: categoryType === 'parent' ? 'var(--pa-accent-fg, #1e40af)' : 'var(--pa-text-2, #475569)',
                    fontWeight: '700',
                    fontSize: '13.5px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <FolderTree size={18} color={categoryType === 'parent' ? '#2563eb' : '#94a3b8'} />
                  <div style={{ textAlign: 'left' }}>
                    <div>Category (Top Level)</div>
                    <div style={{ fontSize: '11.5px', fontWeight: '400', color: 'var(--pa-text-3, #64748b)' }}>
                      Primary classification
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCategoryType('sub');
                  }}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: categoryType === 'sub' ? '2px solid var(--pa-ok-line, #16a34a)' : '1px solid var(--pa-line-2, #e2e8f0)',
                    background: categoryType === 'sub' ? 'var(--pa-ok-bg, #f0fdf4)' : 'var(--pa-surface-1, #ffffff)',
                    color: categoryType === 'sub' ? 'var(--pa-ok, #166534)' : 'var(--pa-text-2, #475569)',
                    fontWeight: '700',
                    fontSize: '13.5px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <CornerDownRight size={18} color={categoryType === 'sub' ? '#16a34a' : '#94a3b8'} />
                  <div style={{ textAlign: 'left' }}>
                    <div>Sub-Category</div>
                    <div style={{ fontSize: '11.5px', fontWeight: '400', color: 'var(--pa-text-3, #64748b)' }}>
                      Nested under a parent
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Department Selection */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
              Department <span style={{ color: 'var(--pa-bad, #dc2626)' }}>*</span>
            </label>
            <select
              value={formData.department_id}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              disabled={isEditing && editingCategory?.sub_category_count > 0}
              style={{
                width: '100%',
                height: '42px',
                borderRadius: '9px',
                border: localErrors.department_id || fieldErrors.department_id ? '1px solid var(--pa-bad-line, #ef4444)' : '1px solid var(--pa-line-3, #cbd5e1)',
                padding: '0 12px',
                fontSize: '14px',
                color: 'var(--pa-text-1, #0f172a)',
                background: isEditing && editingCategory?.sub_category_count > 0 ? 'var(--pa-fill-2, #f1f5f9)' : 'var(--pa-surface-1, #ffffff)',
                cursor: isEditing && editingCategory?.sub_category_count > 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <option value="" disabled>Select Department</option>
              {departments.map((dept) => (
                <option key={dept.department_id} value={dept.department_id}>
                  {dept.department_name} ({dept.department_code})
                </option>
              ))}
            </select>
            {(localErrors.department_id || fieldErrors.department_id) && (
              <span style={{ fontSize: '12px', color: 'var(--pa-bad, #ef4444)', marginTop: '4px', display: 'block' }}>
                {localErrors.department_id || fieldErrors.department_id}
              </span>
            )}
            {isEditing && editingCategory?.sub_category_count > 0 && (
              <span style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginTop: '3px', display: 'block' }}>
                Department locked because this category contains sub-categories.
              </span>
            )}
          </div>

          {/* Parent Category (if sub-category) */}
          {categoryType === 'sub' && (
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Parent Category <span style={{ color: 'var(--pa-bad, #dc2626)' }}>*</span>
              </label>
              {isLoadingParents ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
                  <Loader2 size={16} className="animate-spin" />
                  Loading parent categories...
                </div>
              ) : filteredParents.length === 0 ? (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: 'var(--pa-bad-bg, #fef2f2)',
                    border: '1px solid var(--pa-bad-line, #fecaca)',
                    fontSize: '13px',
                    color: 'var(--pa-bad, #991b1b)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <AlertCircle size={16} />
                  <span>No parent categories available in this department. Please create a parent category first.</span>
                </div>
              ) : (
                <select
                  value={formData.parent_category_id || ''}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setFormData((prev) => ({ ...prev, parent_category_id: pid }));
                    if (localErrors.parent_category_id) {
                      setLocalErrors((prev) => ({ ...prev, parent_category_id: null }));
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '42px',
                    borderRadius: '9px',
                    border: localErrors.parent_category_id || fieldErrors.parent_category_id ? '1px solid var(--pa-bad-line, #ef4444)' : '1px solid var(--pa-line-3, #cbd5e1)',
                    padding: '0 12px',
                    fontSize: '14px',
                    color: 'var(--pa-text-1, #0f172a)',
                    background: 'var(--pa-surface-1, #ffffff)',
                  }}
                >
                  <option value="" disabled>Select Parent Category</option>
                  {filteredParents.map((parent) => (
                    <option key={parent.category_id} value={parent.category_id}>
                      {parent.category_name} ({parent.category_code})
                    </option>
                  ))}
                </select>
              )}
              {(localErrors.parent_category_id || fieldErrors.parent_category_id) && (
                <span style={{ fontSize: '12px', color: 'var(--pa-bad, #ef4444)', marginTop: '4px', display: 'block' }}>
                  {localErrors.parent_category_id || fieldErrors.parent_category_id}
                </span>
              )}
            </div>
          )}

          {/* Name & Code Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Category Name <span style={{ color: 'var(--pa-bad, #dc2626)' }}>*</span>
              </label>
              <input
                type="text"
                value={formData.category_name}
                onChange={handleNameChange}
                placeholder={categoryType === 'sub' ? 'e.g. Authentication Failure' : 'e.g. API Issue'}
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '9px',
                  border: localErrors.category_name || fieldErrors.category_name ? '1px solid var(--pa-bad-line, #ef4444)' : '1px solid var(--pa-line-3, #cbd5e1)',
                  padding: '0 12px',
                  fontSize: '14px',
                  color: 'var(--pa-text-1, #0f172a)',
                  outline: 'none',
                }}
              />
              {(localErrors.category_name || fieldErrors.category_name) && (
                <span style={{ fontSize: '12px', color: 'var(--pa-bad, #ef4444)', marginTop: '4px', display: 'block' }}>
                  {localErrors.category_name || fieldErrors.category_name}
                </span>
              )}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Category Code <span style={{ color: 'var(--pa-bad, #dc2626)' }}>*</span>
              </label>
              <input
                type="text"
                value={formData.category_code}
                onChange={handleCodeChange}
                placeholder="e.g. api_issue"
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '9px',
                  border: localErrors.category_code || fieldErrors.category_code ? '1px solid var(--pa-bad-line, #ef4444)' : '1px solid var(--pa-line-3, #cbd5e1)',
                  padding: '0 12px',
                  fontSize: '13.5px',
                  fontFamily: 'monospace',
                  color: 'var(--pa-text-1, #0f172a)',
                  outline: 'none',
                }}
              />
              {(localErrors.category_code || fieldErrors.category_code) && (
                <span style={{ fontSize: '12px', color: 'var(--pa-bad, #ef4444)', marginTop: '4px', display: 'block' }}>
                  {localErrors.category_code || fieldErrors.category_code}
                </span>
              )}
            </div>
          </div>

          {/* Default Priority Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '8px' }}>
              Default Ticket Priority
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
              {PRIORITIES.map((p) => {
                const isSelected = formData.default_priority === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, default_priority: p.value }))}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: isSelected ? `2px solid ${p.color}` : '1px solid #e2e8f0',
                      background: isSelected ? p.bg : 'var(--pa-surface-1, #ffffff)',
                      color: isSelected ? p.color : 'var(--pa-text-3, #64748b)',
                      fontSize: '13px',
                      fontWeight: isSelected ? '700' : '500',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      transition: 'all 0.1s ease',
                    }}
                  >
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: p.color,
                      }}
                    />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
            <span style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginTop: '4px', display: 'block' }}>
              Initial priority applied when a ticket is filed under this category.
            </span>
          </div>


          {/* Sort Order & Active Status Row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Sort Order
              </label>
              <input
                type="number"
                min="0"
                max="9999"
                value={formData.sort_order}
                onChange={(e) => setFormData((prev) => ({ ...prev, sort_order: e.target.value }))}
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '9px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  padding: '0 12px',
                  fontSize: '14px',
                  color: 'var(--pa-text-1, #0f172a)',
                  outline: 'none',
                }}
              />
              <span style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginTop: '2px', display: 'block' }}>
                Lower numbers display first (0, 10, 20...).
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Status
              </label>
              <select
                value={formData.is_active ? 'true' : 'false'}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, is_active: e.target.value === 'true' }))
                }
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '9px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  padding: '0 12px',
                  fontSize: '14px',
                  color: 'var(--pa-text-1, #0f172a)',
                  background: 'var(--pa-surface-1, #ffffff)',
                }}
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
              <span style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginTop: '2px', display: 'block' }}>
                Inactive categories cannot receive new tickets.
              </span>
            </div>
          </div>

          {/* Description */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
              Description
            </label>
            <textarea
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Describe this category's scope or purpose..."
              style={{
                width: '100%',
                borderRadius: '9px',
                border: localErrors.description || fieldErrors.description ? '1px solid var(--pa-bad-line, #ef4444)' : '1px solid var(--pa-line-3, #cbd5e1)',
                padding: '10px 12px',
                fontSize: '13.5px',
                color: 'var(--pa-text-1, #0f172a)',
                outline: 'none',
                resize: 'vertical',
              }}
            />
            {(localErrors.description || fieldErrors.description) && (
              <span style={{ fontSize: '12px', color: 'var(--pa-bad, #ef4444)', marginTop: '4px', display: 'block' }}>
                {localErrors.description || fieldErrors.description}
              </span>
            )}
          </div>

          {/* Modal Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
              paddingTop: '12px',
              borderTop: '1px solid var(--pa-line-1, #f1f5f9)',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                background: 'var(--pa-surface-1, #ffffff)',
                color: 'var(--pa-text-2, #475569)',
                fontSize: '13.5px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 22px',
                borderRadius: '8px',
                border: 'none',
                background: 'var(--accent, #f26b38)',
                color: '#ffffff',
                fontSize: '13.5px',
                fontWeight: '700',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.7 : 1,
              }}
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              <span>{isEditing ? 'Save Changes' : 'Create Category'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
