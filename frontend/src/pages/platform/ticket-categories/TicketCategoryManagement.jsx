/**
 * frontend/src/pages/platform/ticket-categories/TicketCategoryManagement.jsx
 *
 * Super Admin Management Screen for Ticket Categories & Sub-Categories.
 * Provides hierarchical department-grouped classification management,
 * default priority configuration, client visibility control, and CRUD actions.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  FolderTree,
  CornerDownRight,
  Plus,
  Search,
  RefreshCw,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Power,
  Layers,
  Flag,
  Loader2,
  ChevronRight,
  Building2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useTicketCategoryStore } from '../../../features/ticket-categories/store/useTicketCategoryStore';
import CategoryModal from './CategoryModal';
import Pagination from '../../../components/ui/Pagination';

const PRIORITY_BADGES = {
  low: { label: 'Low', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  high: { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

export default function TicketCategoryManagement() {
  const {
    categories,
    categoryPagination,
    categoryStats,
    departments,
    isLoading,
    togglingId,
    deletingId,
    error,
    fetchCategories,
    fetchDepartments,
    toggleCategoryStatus,
    deleteCategory,
    clearErrors,
  } = useTicketCategoryStore();

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [initialParent, setInitialParent] = useState(null);
  const [initialDeptId, setInitialDeptId] = useState(null);

  useEffect(() => {
    fetchDepartments();
  }, [fetchDepartments]);

  // Reset pagination to 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedDeptId, statusFilter, searchQuery]);

  useEffect(() => {
    fetchCategories({
      includeInactive: true,
      departmentId: selectedDeptId === 'all' ? undefined : selectedDeptId,
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: searchQuery || undefined,
      page: currentPage,
      limit: pageSize,
    });
  }, [fetchCategories, selectedDeptId, statusFilter, searchQuery, currentPage, pageSize]);

  // Derived filtered categories
  const filteredCategories = useMemo(() => {
    return categories.filter((cat) => {
      // Department filter
      if (selectedDeptId !== 'all' && cat.department_id !== selectedDeptId) {
        return false;
      }

      // Status filter
      if (statusFilter === 'active' && !cat.is_active) return false;
      if (statusFilter === 'inactive' && cat.is_active) return false;

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const name = (cat.category_name || '').toLowerCase();
      const code = (cat.category_code || '').toLowerCase();
      const desc = (cat.description || '').toLowerCase();
      const deptName = (cat.department_name || '').toLowerCase();
      const parentName = (cat.parent_category_name || '').toLowerCase();

      return (
        name.includes(q) ||
        code.includes(q) ||
        desc.includes(q) ||
        deptName.includes(q) ||
        parentName.includes(q)
      );
    });
  }, [categories, selectedDeptId, statusFilter, searchQuery]);

  // Stats calculation
  const stats = useMemo(() => {
    if (categoryStats) {
      return {
        total: categoryStats.total ?? 0,
        parents: categoryStats.parents ?? 0,
        subCategories: categoryStats.sub_categories ?? 0,
        active: categoryStats.active ?? 0,
        inactive: categoryStats.inactive ?? 0,
      };
    }
    const total = categories.length;
    const parents = categories.filter((c) => !c.parent_category_id).length;
    const subCategories = total - parents;
    const active = categories.filter((c) => c.is_active).length;
    const inactive = total - active;

    return { total, parents, subCategories, active, inactive };
  }, [categories, categoryStats]);

  // Group filtered categories by Department -> Parent -> Sub-Categories
  const groupedData = useMemo(() => {
    // 1. Group by department_id
    const deptMap = {};

    filteredCategories.forEach((cat) => {
      const deptId = cat.department_id;
      if (!deptMap[deptId]) {
        deptMap[deptId] = {
          department_id: deptId,
          department_name: cat.department_name || 'Unknown Department',
          department_code: cat.department_code || '',
          parents: {},
          orphanedSubs: [],
        };
      }

      if (!cat.parent_category_id) {
        // It is a top-level parent category
        if (!deptMap[deptId].parents[cat.category_id]) {
          deptMap[deptId].parents[cat.category_id] = {
            ...cat,
            subCategories: [],
          };
        } else {
          deptMap[deptId].parents[cat.category_id] = {
            ...cat,
            subCategories: deptMap[deptId].parents[cat.category_id].subCategories,
          };
        }
      } else {
        // It is a sub-category
        const parentId = cat.parent_category_id;
        if (!deptMap[deptId].parents[parentId]) {
          // If parent is not yet in map (or filtered out), create a stub or push to orphaned
          deptMap[deptId].parents[parentId] = {
            category_id: parentId,
            category_name: cat.parent_category_name || 'Parent Category',
            category_code: cat.parent_category_code || '',
            isStub: true,
            subCategories: [cat],
          };
        } else {
          deptMap[deptId].parents[parentId].subCategories.push(cat);
        }
      }
    });

    return Object.values(deptMap);
  }, [filteredCategories]);

  // Modal actions
  const handleOpenCreateParent = (deptId = null) => {
    clearErrors();
    setEditingCategory(null);
    setInitialParent(null);
    setInitialDeptId(deptId);
    setIsModalOpen(true);
  };

  const handleOpenCreateSub = (parentCategory) => {
    clearErrors();
    setEditingCategory(null);
    setInitialParent(parentCategory);
    setInitialDeptId(parentCategory.department_id);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (category) => {
    clearErrors();
    setEditingCategory(category);
    setInitialParent(null);
    setInitialDeptId(category.department_id);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingCategory(null);
    setInitialParent(null);
    setInitialDeptId(null);
    clearErrors();
  };

  // Status toggle handler
  const handleToggleStatus = async (cat) => {
    const isActivating = !cat.is_active;
    const res = await toggleCategoryStatus(cat.category_id, cat.is_active);

    if (res.success) {
      if (isActivating) {
        toast.success(`Category "${cat.category_name}" activated.`);
      } else {
        if (res.deactivatedChildrenCount > 0) {
          toast.info(
            `Category "${cat.category_name}" and its ${res.deactivatedChildrenCount} sub-categor${
              res.deactivatedChildrenCount === 1 ? 'y were' : 'ies were'
            } deactivated.`
          );
        } else {
          toast.success(`Category "${cat.category_name}" deactivated.`);
        }
      }
    } else {
      toast.error(res.error || 'Failed to update category status.');
    }
  };

  // Delete category handler
  const handleDeleteCategory = async (cat) => {
    const hasChildren = Number(cat.sub_category_count || 0) > 0;
    if (hasChildren) {
      toast.error('Cannot delete category with sub-categories. Please delete or reassign sub-categories first.');
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete category "${cat.category_name}" (${cat.category_code})?`
    );
    if (!confirmed) return;

    const res = await deleteCategory(cat.category_id);
    if (res.success) {
      toast.success(`Category "${cat.category_name}" deleted.`);
    } else {
      toast.error(res.error || 'Failed to delete category.');
    }
  };

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            style={{
              margin: '0 0 6px',
              fontSize: '24px',
              fontWeight: '800',
              color: '#0f172a',
              letterSpacing: '-0.02em',
            }}
          >
            Ticket Categories & Sub-Categories
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Configure dynamic 2-level ticket classification per department, set default priorities, and manage client visibility.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenCreateParent()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 20px',
            borderRadius: '10px',
            background: 'var(--accent, #f26b38)',
            color: '#ffffff',
            fontSize: '14px',
            fontWeight: '700',
            border: 'none',
            boxShadow: '0 4px 14px rgba(242, 107, 56, 0.25)',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <Plus size={18} />
          <span>New Category</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Total Classifications */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <FolderTree size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Total Classifications</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>
              {stats.total}{' '}
              <span style={{ fontSize: '12px', fontWeight: '500', color: '#94a3b8' }}>
                ({stats.parents} cats, {stats.subCategories} subs)
              </span>
            </div>
          </div>
        </div>

        {/* Active Classifications */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#10b981',
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Active Categories</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#047857' }}>{stats.active}</div>
          </div>
        </div>

        {/* Inactive Categories */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
            }}
          >
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Inactive Categories</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#475569' }}>{stats.inactive}</div>
          </div>
        </div>
      </div>

      {/* Main Container Card */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
          overflow: 'hidden',
        }}
      >
        {/* Filters Toolbar */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', flex: 1 }}>
            {/* Search Box */}
            <div style={{ position: 'relative', width: '280px', maxWidth: '100%' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search categories, codes, depts..."
                style={{
                  width: '100%',
                  height: '40px',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  padding: '0 14px 0 36px',
                  fontSize: '13.5px',
                  outline: 'none',
                  background: '#f8fafc',
                }}
              />
              <Search
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute',
                    right: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    background: 'none',
                    border: 'none',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Department Filter Dropdown */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Building2 size={16} color="#64748b" />
              <select
                value={selectedDeptId}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                style={{
                  height: '40px',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  padding: '0 12px',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: '#334155',
                  background: '#ffffff',
                  cursor: 'pointer',
                }}
              >
                <option value="all">All Departments ({departments.length})</option>
                {departments.map((dept) => (
                  <option key={dept.department_id} value={dept.department_id}>
                    {dept.department_name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter Tabs */}
            <div
              style={{
                display: 'inline-flex',
                background: '#f1f5f9',
                padding: '3px',
                borderRadius: '8px',
                gap: '2px',
              }}
            >
              {[
                { key: 'all', label: 'All Status' },
                { key: 'active', label: 'Active' },
                { key: 'inactive', label: 'Inactive' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: statusFilter === tab.key ? '700' : '500',
                    background: statusFilter === tab.key ? '#ffffff' : 'transparent',
                    color: statusFilter === tab.key ? '#0f172a' : '#64748b',
                    boxShadow: statusFilter === tab.key ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>


          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchCategories({ includeInactive: true })}
            disabled={isLoading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Global Error Banner */}
        {error && (
          <div
            style={{
              padding: '14px 24px',
              background: '#fef2f2',
              borderBottom: '1px solid #fee2e2',
              color: '#b91c1c',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Content Body */}
        {isLoading && categories.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px', color: '#2563eb' }} />
            <div style={{ fontSize: '15px', fontWeight: '600' }}>Loading ticket categories...</div>
          </div>
        ) : filteredCategories.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <FolderTree size={44} color="#cbd5e1" style={{ margin: '0 auto 14px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
              {searchQuery || selectedDeptId !== 'all' || statusFilter !== 'all'
                ? 'No categories match your filters'
                : 'No ticket categories configured yet'}
            </div>
            <p style={{ fontSize: '14px', margin: '0 0 20px', color: '#94a3b8' }}>
              {searchQuery || selectedDeptId !== 'all'
                ? 'Try adjusting your search query, department, or status filters.'
                : 'Define your first ticket category to begin structuring issues by department.'}
            </p>
            {categories.length === 0 && (
              <button
                type="button"
                onClick={() => handleOpenCreateParent()}
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  background: 'var(--accent, #f26b38)',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: '700',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                + Create First Category
              </button>
            )}
          </div>
        ) : (
          <div style={{ padding: '0' }}>
            {groupedData.map((deptGroup) => {
              const parentList = Object.values(deptGroup.parents);
              return (
                <div
                  key={deptGroup.department_id}
                  style={{
                    borderBottom: '2px solid #f1f5f9',
                  }}
                >
                  {/* Department Group Header */}
                  <div
                    style={{
                      background: '#f8fafc',
                      padding: '14px 24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #e2e8f0',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <Building2 size={18} color="#2563eb" />
                      <span style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
                        {deptGroup.department_name}
                      </span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontSize: '12px',
                          color: '#64748b',
                          background: '#e2e8f0',
                          padding: '2px 8px',
                          borderRadius: '5px',
                        }}
                      >
                        {deptGroup.department_code}
                      </span>
                      <span
                        style={{
                          fontSize: '12px',
                          color: '#64748b',
                          fontWeight: '600',
                        }}
                      >
                        ({parentList.length} categories)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenCreateParent(deptGroup.department_id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '5px 12px',
                        borderRadius: '7px',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        color: '#2563eb',
                        fontSize: '12.5px',
                        fontWeight: '700',
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={14} />
                      <span>Add Category</span>
                    </button>
                  </div>

                  {/* Categories & Subcategories Table */}
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                      <thead>
                        <tr style={{ background: '#ffffff', borderBottom: '1px solid #f1f5f9' }}>
                          <th style={{ padding: '12px 24px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                            Category / Sub-Category
                          </th>
                          <th style={{ padding: '12px 20px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                            Code
                          </th>
                          <th style={{ padding: '12px 20px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                            Default Priority
                          </th>

                          <th style={{ padding: '12px 20px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                            Status
                          </th>
                          <th style={{ padding: '12px 20px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                            Sort Order
                          </th>
                          <th style={{ padding: '12px 24px', fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', textAlign: 'right' }}>
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {parentList.map((parent) => {
                          const isParentToggling = togglingId === parent.category_id;
                          const isParentDeleting = deletingId === parent.category_id;
                          const pPriority = PRIORITY_BADGES[parent.default_priority] || PRIORITY_BADGES.medium;

                          return (
                            <React.Fragment key={parent.category_id}>
                              {/* Parent Category Row */}
                              <tr
                                style={{
                                  borderBottom: '1px solid #f1f5f9',
                                  background: parent.isStub ? '#f8fafc' : '#ffffff',
                                  transition: 'background 0.1s ease',
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                                onMouseLeave={(e) =>
                                  (e.currentTarget.style.background = parent.isStub ? '#f8fafc' : '#ffffff')
                                }
                              >
                                {/* Name */}
                                <td style={{ padding: '14px 24px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                    <div
                                      style={{
                                        width: '34px',
                                        height: '34px',
                                        borderRadius: '8px',
                                        background: parent.is_active ? '#eff6ff' : '#f1f5f9',
                                        color: parent.is_active ? '#2563eb' : '#94a3b8',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                    >
                                      <FolderTree size={18} />
                                    </div>
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span style={{ fontWeight: '700', color: '#0f172a', fontSize: '14px' }}>
                                          {parent.category_name}
                                        </span>
                                        {parent.subCategories.length > 0 && (
                                          <span
                                            style={{
                                              fontSize: '11px',
                                              fontWeight: '600',
                                              color: '#0369a1',
                                              background: '#e0f2fe',
                                              padding: '2px 7px',
                                              borderRadius: '10px',
                                            }}
                                          >
                                            {parent.subCategories.length} sub-categor{parent.subCategories.length === 1 ? 'y' : 'ies'}
                                          </span>
                                        )}
                                      </div>
                                      {parent.description && (
                                        <div
                                          style={{
                                            fontSize: '12px',
                                            color: '#64748b',
                                            marginTop: '2px',
                                            maxWidth: '380px',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                          }}
                                          title={parent.description}
                                        >
                                          {parent.description}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Code */}
                                <td style={{ padding: '14px 20px' }}>
                                  <span
                                    style={{
                                      fontFamily: 'monospace',
                                      fontSize: '12px',
                                      fontWeight: '600',
                                      background: '#f1f5f9',
                                      color: '#334155',
                                      padding: '3px 8px',
                                      borderRadius: '6px',
                                      border: '1px solid #e2e8f0',
                                    }}
                                  >
                                    {parent.category_code}
                                  </span>
                                </td>

                                {/* Default Priority */}
                                <td style={{ padding: '14px 20px' }}>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      padding: '3px 9px',
                                      borderRadius: '6px',
                                      fontSize: '12px',
                                      fontWeight: '700',
                                      background: pPriority.bg,
                                      color: pPriority.color,
                                      border: `1px solid ${pPriority.border}`,
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: '6px',
                                        height: '6px',
                                        borderRadius: '50%',
                                        background: pPriority.color,
                                      }}
                                    />
                                    <span>{pPriority.label}</span>
                                  </span>
                                </td>



                                {/* Status */}
                                <td style={{ padding: '14px 20px' }}>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      padding: '3px 9px',
                                      borderRadius: '12px',
                                      fontSize: '12px',
                                      fontWeight: '700',
                                      background: parent.is_active ? '#dcfce7' : '#f1f5f9',
                                      color: parent.is_active ? '#15803d' : '#64748b',
                                      border: parent.is_active ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: '6px',
                                        height: '6px',
                                        borderRadius: '50%',
                                        background: parent.is_active ? '#16a34a' : '#94a3b8',
                                      }}
                                    />
                                    <span>{parent.is_active ? 'Active' : 'Inactive'}</span>
                                  </span>
                                </td>

                                {/* Sort Order */}
                                <td style={{ padding: '14px 20px', fontSize: '13px', color: '#64748b' }}>
                                  #{parent.sort_order ?? 0}
                                </td>

                                {/* Actions */}
                                <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    {/* + Add Sub-Category Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCreateSub(parent)}
                                      title="Add Sub-Category under this Category"
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        padding: '5px 10px',
                                        borderRadius: '7px',
                                        background: '#f0fdf4',
                                        border: '1px solid #bbf7d0',
                                        color: '#15803d',
                                        fontSize: '12px',
                                        fontWeight: '700',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <Plus size={13} />
                                      <span>Sub-Category</span>
                                    </button>

                                    {/* Edit Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEdit(parent)}
                                      title="Edit Category"
                                      style={{
                                        padding: '5px 10px',
                                        borderRadius: '7px',
                                        border: '1px solid #cbd5e1',
                                        background: '#ffffff',
                                        color: '#475569',
                                        fontSize: '12px',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <Edit2 size={13} />
                                    </button>

                                    {/* Power / Toggle Active */}
                                    <button
                                      type="button"
                                      onClick={() => handleToggleStatus(parent)}
                                      disabled={isParentToggling}
                                      title={parent.is_active ? 'Deactivate Category' : 'Activate Category'}
                                      style={{
                                        padding: '5px 10px',
                                        borderRadius: '7px',
                                        border: parent.is_active ? '1px solid #fecaca' : '1px solid #bbf7d0',
                                        background: parent.is_active ? '#fef2f2' : '#f0fdf4',
                                        color: parent.is_active ? '#b91c1c' : '#15803d',
                                        fontSize: '12px',
                                        fontWeight: '600',
                                        cursor: isParentToggling ? 'not-allowed' : 'pointer',
                                      }}
                                    >
                                      {isParentToggling ? (
                                        <Loader2 size={13} className="animate-spin" />
                                      ) : (
                                        <Power size={13} />
                                      )}
                                    </button>

                                    {/* Delete Button (if 0 children) */}
                                    {parent.subCategories.length === 0 && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCategory(parent)}
                                        disabled={isParentDeleting}
                                        title="Delete Category"
                                        style={{
                                          padding: '5px 8px',
                                          borderRadius: '7px',
                                          border: '1px solid #f1f5f9',
                                          background: '#ffffff',
                                          color: '#94a3b8',
                                          cursor: isParentDeleting ? 'not-allowed' : 'pointer',
                                        }}
                                      >
                                        {isParentDeleting ? (
                                          <Loader2 size={13} className="animate-spin" />
                                        ) : (
                                          <Trash2 size={13} />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>

                              {/* Nested Sub-Category Rows */}
                              {parent.subCategories.map((sub) => {
                                const isSubToggling = togglingId === sub.category_id;
                                const isSubDeleting = deletingId === sub.category_id;
                                const sPriority = PRIORITY_BADGES[sub.default_priority] || PRIORITY_BADGES.medium;

                                return (
                                  <tr
                                    key={sub.category_id}
                                    style={{
                                      borderBottom: '1px solid #f8fafc',
                                      background: '#fafcff',
                                      transition: 'background 0.1s ease',
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = '#f1f5f9')}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = '#fafcff')}
                                  >
                                    {/* Name with indentation tree line */}
                                    <td style={{ padding: '10px 24px 10px 48px' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <div
                                          style={{
                                            color: '#94a3b8',
                                            display: 'flex',
                                            alignItems: 'center',
                                          }}
                                        >
                                          <CornerDownRight size={16} />
                                        </div>
                                        <div
                                          style={{
                                            width: '28px',
                                            height: '28px',
                                            borderRadius: '6px',
                                            background: sub.is_active ? '#f0fdf4' : '#f1f5f9',
                                            color: sub.is_active ? '#16a34a' : '#94a3b8',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                          }}
                                        >
                                          <FolderTree size={14} />
                                        </div>
                                        <div>
                                          <div style={{ fontWeight: '600', color: '#1e293b', fontSize: '13.5px' }}>
                                            {sub.category_name}
                                          </div>
                                          {sub.description && (
                                            <div
                                              style={{
                                                fontSize: '11.5px',
                                                color: '#64748b',
                                                maxWidth: '350px',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                              }}
                                              title={sub.description}
                                            >
                                              {sub.description}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </td>

                                    {/* Code */}
                                    <td style={{ padding: '10px 20px' }}>
                                      <span
                                        style={{
                                          fontFamily: 'monospace',
                                          fontSize: '11.5px',
                                          fontWeight: '600',
                                          background: '#ffffff',
                                          color: '#475569',
                                          padding: '2px 7px',
                                          borderRadius: '5px',
                                          border: '1px solid #e2e8f0',
                                        }}
                                      >
                                        {sub.category_code}
                                      </span>
                                    </td>

                                    {/* Priority */}
                                    <td style={{ padding: '10px 20px' }}>
                                      <span
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                          padding: '2px 7px',
                                          borderRadius: '5px',
                                          fontSize: '11.5px',
                                          fontWeight: '700',
                                          background: sPriority.bg,
                                          color: sPriority.color,
                                          border: `1px solid ${sPriority.border}`,
                                        }}
                                      >
                                        <span
                                          style={{
                                            width: '5px',
                                            height: '5px',
                                            borderRadius: '50%',
                                            background: sPriority.color,
                                          }}
                                        />
                                        <span>{sPriority.label}</span>
                                      </span>
                                    </td>



                                    {/* Status */}
                                    <td style={{ padding: '10px 20px' }}>
                                      <span
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                          padding: '2px 7px',
                                          borderRadius: '10px',
                                          fontSize: '11.5px',
                                          fontWeight: '700',
                                          background: sub.is_active ? '#dcfce7' : '#f1f5f9',
                                          color: sub.is_active ? '#15803d' : '#64748b',
                                          border: sub.is_active ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                                        }}
                                      >
                                        <span
                                          style={{
                                            width: '5px',
                                            height: '5px',
                                            borderRadius: '50%',
                                            background: sub.is_active ? '#16a34a' : '#94a3b8',
                                          }}
                                        />
                                        <span>{sub.is_active ? 'Active' : 'Inactive'}</span>
                                      </span>
                                    </td>

                                    {/* Sort Order */}
                                    <td style={{ padding: '10px 20px', fontSize: '12px', color: '#64748b' }}>
                                      #{sub.sort_order ?? 0}
                                    </td>

                                    {/* Actions */}
                                    <td style={{ padding: '10px 24px', textAlign: 'right' }}>
                                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                        {/* Edit Button */}
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEdit(sub)}
                                          title="Edit Sub-Category"
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: '6px',
                                            border: '1px solid #cbd5e1',
                                            background: '#ffffff',
                                            color: '#475569',
                                            fontSize: '11.5px',
                                            fontWeight: '600',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          <Edit2 size={12} />
                                        </button>

                                        {/* Power / Toggle Active */}
                                        <button
                                          type="button"
                                          onClick={() => handleToggleStatus(sub)}
                                          disabled={isSubToggling}
                                          title={sub.is_active ? 'Deactivate Sub-Category' : 'Activate Sub-Category'}
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: '6px',
                                            border: sub.is_active ? '1px solid #fecaca' : '1px solid #bbf7d0',
                                            background: sub.is_active ? '#fef2f2' : '#f0fdf4',
                                            color: sub.is_active ? '#b91c1c' : '#15803d',
                                            fontSize: '11.5px',
                                            fontWeight: '600',
                                            cursor: isSubToggling ? 'not-allowed' : 'pointer',
                                          }}
                                        >
                                          {isSubToggling ? (
                                            <Loader2 size={12} className="animate-spin" />
                                          ) : (
                                            <Power size={12} />
                                          )}
                                        </button>

                                        {/* Delete Button */}
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteCategory(sub)}
                                          disabled={isSubDeleting}
                                          title="Delete Sub-Category"
                                          style={{
                                            padding: '4px 6px',
                                            borderRadius: '6px',
                                            border: '1px solid #f1f5f9',
                                            background: '#ffffff',
                                            color: '#94a3b8',
                                            cursor: isSubDeleting ? 'not-allowed' : 'pointer',
                                          }}
                                        >
                                          {isSubDeleting ? (
                                            <Loader2 size={12} className="animate-spin" />
                                          ) : (
                                            <Trash2 size={12} />
                                          )}
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Footer */}
        {!isLoading && categoryPagination && categoryPagination.total > 0 && (
          <Pagination
            currentPage={categoryPagination.page}
            totalPages={categoryPagination.totalPages}
            totalItems={categoryPagination.total}
            limit={categoryPagination.limit}
            onPageChange={setCurrentPage}
            onLimitChange={(newLimit) => {
              setPageSize(newLimit);
              setCurrentPage(1);
            }}
            isLoading={isLoading}
          />
        )}
      </div>

      {/* Category Create / Edit Modal */}
      <CategoryModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        editingCategory={editingCategory}
        initialParent={initialParent}
        initialDepartmentId={initialDeptId}
      />
    </div>
  );
}
