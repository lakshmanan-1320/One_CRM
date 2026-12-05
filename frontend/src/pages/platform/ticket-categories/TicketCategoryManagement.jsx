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
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import './categories.css';
import Pagination from '../../../components/ui/Pagination';

const PRIORITY_BADGES = {
  low: { label: 'Low', tone: 'info', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  medium: { label: 'Medium', tone: 'warn', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  high: { label: 'High', tone: 'accent', color: 'var(--pa-accent-fg, #ea580c)', bg: 'var(--pa-accent-tint, #fff7ed)', border: 'var(--pa-accent-line, #fed7aa)' },
  urgent: { label: 'Urgent', tone: 'bad', color: 'var(--pa-bad, #dc2626)', bg: 'var(--pa-bad-bg, #fef2f2)', border: 'var(--pa-bad-line, #fecaca)' },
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

  const deptCounts = useMemo(() => {
    const counts = {};
    categories.forEach((cat) => {
      counts[cat.department_id] = (counts[cat.department_id] || 0) + 1;
    });
    return counts;
  }, [categories]);

  const hasFilters = Boolean(searchQuery) || selectedDeptId !== 'all' || statusFilter !== 'all';
  const activeShare = stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0;

  const renderPriority = (value) => {
    const badge = PRIORITY_BADGES[value] || PRIORITY_BADGES.medium;
    return (
      <span className={`ui-chip ui-chip--${badge.tone}`} title="Default priority">
        <Flag size={12} />
        {badge.label}
      </span>
    );
  };

  const renderStatus = (active) => (
    <span className={`ui-chip ui-chip--${active ? 'ok' : 'muted'}`}>
      <span className="ui-chip-dot" aria-hidden="true" />
      {active ? 'Active' : 'Inactive'}
    </span>
  );

  const renderActions = (cat, { isSub = false } = {}) => {
    const toggling = togglingId === cat.category_id;
    const deleting = deletingId === cat.category_id;
    const noun = isSub ? 'Sub-Category' : 'Category';
    return (
      <div className="tc-actions">
        {!isSub && (
          <button
            type="button"
            className="ui-btn ui-btn--ghost ui-btn--sm"
            onClick={() => handleOpenCreateSub(cat)}
            title="Add Sub-Category under this Category"
          >
            <Plus size={14} />
            Sub-category
          </button>
        )}
        <button
          type="button"
          className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
          onClick={() => handleOpenEdit(cat)}
          title={`Edit ${noun}`}
          aria-label={`Edit ${cat.category_name}`}
        >
          <Edit2 size={14} />
        </button>
        <button
          type="button"
          className={`ui-btn ui-btn--icon ui-btn--sm ${cat.is_active ? 'ui-btn--ghost tc-power-off' : 'ui-btn--ghost tc-power-on'}`}
          onClick={() => handleToggleStatus(cat)}
          disabled={toggling}
          title={cat.is_active ? `Deactivate ${noun}` : `Activate ${noun}`}
          aria-label={cat.is_active ? `Deactivate ${cat.category_name}` : `Activate ${cat.category_name}`}
        >
          {toggling ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
        </button>
        {(isSub || cat.subCategories.length === 0) && (
          <button
            type="button"
            className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm tc-delete"
            onClick={() => handleDeleteCategory(cat)}
            disabled={deleting}
            title={`Delete ${noun}`}
            aria-label={`Delete ${cat.category_name}`}
          >
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="ui-page tc-page">
      <PageHeader
        icon={FolderTree}
        crumbs={['Support', 'Ticket categories']}
        title="Ticket categories"
        subtitle="Two-level classification per department, with default priorities and client visibility."
        actions={(
          <>
            <button
              type="button"
              className="ui-btn ui-btn--secondary ui-btn--icon"
              onClick={() => fetchCategories({ includeInactive: true })}
              disabled={isLoading}
              title="Refresh"
              aria-label="Refresh categories"
            >
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            </button>
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => handleOpenCreateParent()}>
              <Plus size={18} />
              New category
            </button>
          </>
        )}
      />

      <div className="tc-layout">
        {/* Department rail */}
        <aside className="ui-card ui-card--tight tc-rail" aria-label="Departments">
          <div className="tc-summary">
            <div className="tc-ring" style={{ '--pct': activeShare }} aria-label={`${activeShare}% of classifications active`}>
              <b>{stats.total}</b>
              <span>total</span>
            </div>
            <dl>
              <div><dt>Categories</dt><dd>{stats.parents}</dd></div>
              <div><dt>Sub-categories</dt><dd>{stats.subCategories}</dd></div>
              <div><dt>Active</dt><dd className="tc-ok">{stats.active}</dd></div>
              <div><dt>Inactive</dt><dd>{stats.inactive}</dd></div>
            </dl>
          </div>

          <p className="tc-rail-label">Departments</p>
          <nav className="tc-rail-list">
            <button
              type="button"
              className={`tc-rail-item ${selectedDeptId === 'all' ? 'is-active' : ''}`}
              aria-current={selectedDeptId === 'all' ? 'true' : undefined}
              onClick={() => setSelectedDeptId('all')}
            >
              <Layers size={15} />
              <span>All departments</span>
              <em>{departments.length}</em>
            </button>
            {departments.map((dept) => (
              <button
                key={dept.department_id}
                type="button"
                className={`tc-rail-item ${selectedDeptId === dept.department_id ? 'is-active' : ''}`}
                aria-current={selectedDeptId === dept.department_id ? 'true' : undefined}
                onClick={() => setSelectedDeptId(dept.department_id)}
              >
                <Building2 size={15} />
                <span>{dept.department_name}</span>
                {deptCounts[dept.department_id] > 0 && <em>{deptCounts[dept.department_id]}</em>}
              </button>
            ))}
          </nav>
        </aside>

        <section className="tc-main">
          <div className="ui-filterbar tc-toolbar">
            <div className="ui-search">
              <Search size={16} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search categories, codes, departments…"
                aria-label="Search categories"
              />
              {searchQuery && (
                <button type="button" className="tc-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              className="ui-select tc-dept-select"
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              aria-label="Department"
            >
              <option value="all">All Departments ({departments.length})</option>
              {departments.map((dept) => (
                <option key={dept.department_id} value={dept.department_id}>
                  {dept.department_name}
                </option>
              ))}
            </select>

            <SegmentedTabs
              size="sm"
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All status' },
                { value: 'active', label: 'Active', count: stats.active || null },
                { value: 'inactive', label: 'Inactive', count: stats.inactive || null },
              ]}
            />
          </div>

          {error && (
            <div className="tc-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {isLoading && categories.length === 0 ? (
            <div className="ui-card ui-empty">
              <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
              <span>Loading ticket categories…</span>
            </div>
          ) : filteredCategories.length === 0 ? (
            <div className="ui-card ui-empty">
              <span className="ui-empty-icon"><FolderTree size={22} /></span>
              <b>{hasFilters ? 'No categories match your filters' : 'No ticket categories configured yet'}</b>
              <span>
                {searchQuery || selectedDeptId !== 'all'
                  ? 'Try adjusting your search query, department, or status filters.'
                  : 'Define your first ticket category to begin structuring issues by department.'}
              </span>
              {categories.length === 0 && (
                <button type="button" className="ui-btn ui-btn--primary" style={{ marginTop: 12 }} onClick={() => handleOpenCreateParent()}>
                  <Plus size={16} />
                  Create first category
                </button>
              )}
            </div>
          ) : (
            groupedData.map((deptGroup) => {
              const parentList = Object.values(deptGroup.parents);
              return (
                <section key={deptGroup.department_id} className="tc-dept">
                  <header className="tc-dept-head">
                    <span className="ui-tile ui-tile--sm ui-tile--accent"><Building2 size={16} /></span>
                    <h2>{deptGroup.department_name}</h2>
                    {deptGroup.department_code && <span className="tc-code">{deptGroup.department_code}</span>}
                    <span className="tc-dept-count">{parentList.length} {parentList.length === 1 ? 'category' : 'categories'}</span>
                    <button
                      type="button"
                      className="ui-btn ui-btn--secondary ui-btn--sm tc-dept-add"
                      onClick={() => handleOpenCreateParent(deptGroup.department_id)}
                    >
                      <Plus size={14} />
                      Add category
                    </button>
                  </header>

                  <div className="tc-folders">
                    {parentList.map((parent) => (
                      <article key={parent.category_id} className={`ui-card ui-card--flush tc-folder ${parent.is_active === false ? 'is-off' : ''} ${parent.isStub ? 'is-stub' : ''}`}>
                        <div className="tc-row tc-row--parent">
                          <span className={`ui-tile ui-tile--sm ${parent.is_active ? 'ui-tile--accent' : ''}`}><FolderTree size={16} /></span>
                          <div className="tc-name">
                            <div className="tc-name-line">
                              <b>{parent.category_name}</b>
                              {parent.category_code && <span className="tc-code">{parent.category_code}</span>}
                            </div>
                            {parent.description && <small title={parent.description}>{parent.description}</small>}
                          </div>
                          {!parent.isStub && (
                            <div className="tc-meta">
                              {renderPriority(parent.default_priority)}
                              {renderStatus(parent.is_active)}
                              <span className="tc-sort" title="Sort order">#{parent.sort_order ?? 0}</span>
                            </div>
                          )}
                          {!parent.isStub && renderActions(parent)}
                        </div>

                        {parent.subCategories.length > 0 && (
                          <ul className="tc-subs" aria-label={`${parent.category_name} sub-categories`}>
                            {parent.subCategories.map((sub) => (
                              <li key={sub.category_id} className={`tc-row tc-row--sub ${sub.is_active ? '' : 'is-off'}`}>
                                <CornerDownRight size={15} className="tc-branch" aria-hidden="true" />
                                <div className="tc-name">
                                  <div className="tc-name-line">
                                    <b>{sub.category_name}</b>
                                    {sub.category_code && <span className="tc-code">{sub.category_code}</span>}
                                  </div>
                                  {sub.description && <small title={sub.description}>{sub.description}</small>}
                                </div>
                                <div className="tc-meta">
                                  {renderPriority(sub.default_priority)}
                                  {renderStatus(sub.is_active)}
                                  <span className="tc-sort" title="Sort order">#{sub.sort_order ?? 0}</span>
                                </div>
                                {renderActions(sub, { isSub: true })}
                              </li>
                            ))}
                          </ul>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              );
            })
          )}

          {!isLoading && categoryPagination && categoryPagination.total > 0 && (
            <div className="ui-card ui-card--flush tc-pager">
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
            </div>
          )}
        </section>
      </div>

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
