/**
 * frontend/src/pages/platform/departments/DepartmentManagement.jsx
 *
 * Platform Department Management Screen for Super Admin.
 * Handles listing, creating, editing, and toggling active/inactive status
 * of internal platform departments.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  RefreshCw,
  Edit2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  Power,
  Users,
  Layers,
  Loader2,
  Lock,
  Clock4,
  LayoutGrid,
  Rows3,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useDepartmentStore } from '../../../features/departments/store/useDepartmentStore';
import DepartmentMembersModal from './DepartmentMembersModal';
import Pagination from '../../../components/ui/Pagination';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import StatusChip from '../../../components/ui/StatusChip';
import Modal from '../../../components/ui/Modal';
import './departments.css';

const INITIAL_FORM = {
  department_name: '',
  department_code: '',
  description: '',
  is_active: true,
};

export default function DepartmentManagement() {
  const {
    departments,
    pagination,
    deptStats,
    isLoading,
    isSubmitting,
    togglingId,
    error,
    fieldErrors,
    fetchDepartments,
    createDepartment,
    updateDepartment,
    toggleDepartmentStatus,
    openMemberModal,
    clearErrors,
  } = useDepartmentStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [formValidation, setFormValidation] = useState({});
  const [isAutoCode, setIsAutoCode] = useState(true);
  const [view, setView] = useState('cards');

  // Reset to page 1 when search or status filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  // Fetch departments with pagination and filters
  useEffect(() => {
    fetchDepartments({
      page: currentPage,
      limit: pageSize,
      search: searchQuery,
      status: statusFilter,
      includeInactive: true,
    });
  }, [currentPage, pageSize, searchQuery, statusFilter, fetchDepartments]);

  // Derived filtered departments
  const filteredDepartments = useMemo(() => {
    return departments.filter((dept) => {
      // Status filter
      if (statusFilter === 'active' && !dept.is_active) return false;
      if (statusFilter === 'inactive' && dept.is_active) return false;

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const name = (dept.department_name || '').toLowerCase();
      const code = (dept.department_code || '').toLowerCase();
      const desc = (dept.description || '').toLowerCase();

      return name.includes(q) || code.includes(q) || desc.includes(q);
    });
  }, [departments, searchQuery, statusFilter]);

  // Department counts from store or fallback
  const stats = useMemo(() => {
    if (deptStats && (deptStats.total > 0 || deptStats.active > 0 || deptStats.inactive > 0)) {
      return deptStats;
    }
    const total = departments.length;
    const active = departments.filter((d) => d.is_active).length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [deptStats, departments]);

  // Modal open helpers
  const handleOpenCreate = () => {
    clearErrors();
    setFormValidation({});
    setEditingDepartment(null);
    setFormData(INITIAL_FORM);
    setIsAutoCode(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (dept) => {
    clearErrors();
    setFormValidation({});
    setEditingDepartment(dept);
    setFormData({
      department_name: dept.department_name || '',
      department_code: dept.department_code || '',
      description: dept.description || '',
      is_active: dept.is_active !== false,
    });
    setIsAutoCode(false);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingDepartment(null);
    setFormData(INITIAL_FORM);
    setFormValidation({});
    clearErrors();
  };

  // Auto-generate code from name for new departments
  const handleNameChange = (e) => {
    const name = e.target.value;
    setFormData((prev) => {
      const next = { ...prev, department_name: name };
      if (!editingDepartment && isAutoCode) {
        next.department_code = name
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '');
      }
      return next;
    });

    if (formValidation.department_name) {
      setFormValidation((prev) => ({ ...prev, department_name: null }));
    }
  };

  const handleCodeChange = (e) => {
    setIsAutoCode(false);
    const code = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    setFormData((prev) => ({ ...prev, department_code: code }));

    if (formValidation.department_code) {
      setFormValidation((prev) => ({ ...prev, department_code: null }));
    }
  };

  const validateLocalForm = () => {
    const errors = {};
    if (!formData.department_name || !formData.department_name.trim()) {
      errors.department_name = 'Department name is required.';
    } else if (formData.department_name.trim().length < 2) {
      errors.department_name = 'Department name must be at least 2 characters.';
    }

    if (!editingDepartment) {
      if (!formData.department_code || !formData.department_code.trim()) {
        errors.department_code = 'Department code is required.';
      } else if (formData.department_code.trim().length < 2) {
        errors.department_code = 'Department code must be at least 2 characters.';
      } else if (!/^[a-z0-9_-]+$/.test(formData.department_code.trim())) {
        errors.department_code = 'Code may only contain lowercase letters, numbers, hyphens, and underscores.';
      }
    }

    if (formData.description && formData.description.length > 500) {
      errors.description = 'Description cannot exceed 500 characters.';
    }

    setFormValidation(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateLocalForm()) return;

    if (editingDepartment) {
      const updatePayload = {
        department_name: formData.department_name.trim(),
        description: formData.description.trim() || null,
        is_active: formData.is_active,
      };
      const res = await updateDepartment(editingDepartment.department_id, updatePayload);
      if (res.success) {
        toast.success(`Department "${res.data.department_name}" updated successfully.`);
        handleCloseModal();
      } else {
        toast.error(res.error || 'Failed to update department.');
      }
    } else {
      const createPayload = {
        department_name: formData.department_name.trim(),
        department_code: formData.department_code.trim(),
        description: formData.description.trim() || null,
        is_active: formData.is_active,
      };
      const res = await createDepartment(createPayload);
      if (res.success) {
        toast.success(`Department "${res.data.department_name}" created successfully.`);
        handleCloseModal();
      } else {
        toast.error(res.error || 'Failed to create department.');
      }
    }
  };

  const handleToggleStatus = async (dept) => {
    const actionLabel = dept.is_active ? 'deactivated' : 'activated';
    const res = await toggleDepartmentStatus(dept.department_id, dept.is_active);
    if (res.success) {
      toast.success(`Department "${dept.department_name}" ${actionLabel}.`);
    } else {
      toast.error(res.error || `Failed to update status for ${dept.department_name}.`);
    }
  };

  const refresh = () => fetchDepartments({
    page: currentPage,
    limit: pageSize,
    search: searchQuery,
    status: statusFilter,
    includeInactive: true,
  });

  const totalMembers = departments.reduce((sum, d) => sum + (Number(d.total_member_count) || 0), 0);
  const activeMembers = departments.reduce((sum, d) => sum + (Number(d.active_member_count) || 0), 0);
  const fieldError = (key) => formValidation[key] || fieldErrors[key];

  const hoursLabel = (dept) => (dept.business_hours_is_24x7 ? '24×7' : dept.business_hours_name || 'Default hours');

  const renderActions = (dept, compact = false) => {
    const isToggling = togglingId === dept.department_id;
    return (
      <div className="dp-actions">
        <button
          type="button"
          className={`ui-btn ui-btn--sm ${compact ? 'ui-btn--ghost' : 'ui-btn--secondary'}`}
          onClick={() => openMemberModal(dept)}
          title="Manage Department Members & Workload"
        >
          <Users size={14} />
          <span>Members</span>
        </button>
        <button
          type="button"
          className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
          onClick={() => handleOpenEdit(dept)}
          title="Edit Department Details"
          aria-label={`Edit ${dept.department_name}`}
        >
          <Edit2 size={14} />
        </button>
        <button
          type="button"
          className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm ${dept.is_active ? 'dp-off' : 'dp-on'}`}
          onClick={() => handleToggleStatus(dept)}
          disabled={isToggling}
          title={dept.is_active ? 'Deactivate Department' : 'Activate Department'}
          aria-label={`${dept.is_active ? 'Deactivate' : 'Activate'} ${dept.department_name}`}
        >
          {isToggling ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
        </button>
      </div>
    );
  };

  const renderMembers = (dept) => {
    const total = Number(dept.total_member_count) || 0;
    const active = Number(dept.active_member_count) || 0;
    const dots = Math.min(total, 8);
    return (
      <div
        className="dp-members"
        title={`${active} active out of ${total} total members`}
      >
        <span className="dp-seats" aria-hidden="true">
          {Array.from({ length: dots }, (_, i) => (
            <i key={i} className={i < Math.min(active, dots) ? 'is-on' : ''} />
          ))}
          {total > dots && <em>+{total - dots}</em>}
        </span>
        <span><b>{active}</b> active / {total}</span>
      </div>
    );
  };

  return (
    <div className="ui-page dp-page">
      <PageHeader
        variant="split"
        icon={Building2}
        crumbs={['Platform', 'Departments']}
        title="Platform departments"
        subtitle="Internal teams for ticket assignment, support escalations and technical routing."
        actions={(
          <button type="button" className="ui-btn ui-btn--primary" onClick={handleOpenCreate}>
            <Plus size={16} />
            New department
          </button>
        )}
      />

      <div className="dp-overview">
        <div className="ui-card ui-card--tight dp-hero">
          <span className="dp-eyebrow">Departments</span>
          <b>{stats.total}</b>
          <div className="dp-split" aria-label={`${stats.active} active, ${stats.inactive} inactive`}>
            <span className="dp-split-on" style={{ flex: Math.max(stats.active, 0.0001) }} />
            <span className="dp-split-off" style={{ flex: Math.max(stats.inactive, 0.0001) }} />
          </div>
          <div className="dp-legend">
            <span><i className="dp-dot dp-dot--on" /> {stats.active} active</span>
            <span><i className="dp-dot" /> {stats.inactive} inactive</span>
          </div>
        </div>
        <div className="ui-card ui-card--tight dp-hero">
          <span className="dp-eyebrow">People on this page</span>
          <b>{activeMembers}<small> / {totalMembers}</small></b>
          <div className="ui-progress"><span style={{ width: `${totalMembers ? (activeMembers / totalMembers) * 100 : 0}%` }} /></div>
          <div className="dp-legend"><span>Active members across listed departments</span></div>
        </div>
        <div className="ui-card ui-card--tight dp-hero dp-hero--hint">
          <span className="dp-eyebrow">Routing</span>
          <p>Tickets route to a department, then to its active members. Support hours set the SLA clock — change them in <b>Ticket Management → Support Hours</b>.</p>
        </div>
      </div>

      <section className="ui-card ui-card--flush dp-directory">
        <div className="dp-toolbar">
          <div className="ui-search">
            <Search size={16} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search departments or code…"
              aria-label="Search departments"
            />
            {searchQuery && (
              <button type="button" className="dp-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </div>
          <SegmentedTabs
            size="sm"
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'All', count: stats.total },
              { value: 'active', label: 'Active', count: stats.active },
              { value: 'inactive', label: 'Inactive', count: stats.inactive },
            ]}
          />
          <div className="dp-toolbar-right">
            <SegmentedTabs
              size="sm"
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'cards', label: 'Cards', icon: LayoutGrid },
                { value: 'table', label: 'Table', icon: Rows3 },
              ]}
            />
            <button
              type="button"
              className="ui-btn ui-btn--secondary ui-btn--icon"
              onClick={refresh}
              disabled={isLoading}
              title="Refresh"
              aria-label="Refresh departments"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {error && (
          <div className="dp-error" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {isLoading && departments.length === 0 ? (
          <div className="ui-empty">
            <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
            <span>Loading platform departments…</span>
          </div>
        ) : departments.length === 0 ? (
          <div className="ui-empty">
            <span className="ui-empty-icon"><Building2 size={22} /></span>
            <b>
              {searchQuery || statusFilter !== 'all'
                ? 'No departments match your filter'
                : 'No departments created yet'}
            </b>
            <span>
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search criteria or status filter.'
                : 'Get started by creating your first department (e.g. Support, Technical, Billing).'}
            </span>
            {!searchQuery && statusFilter === 'all' && (
              <button type="button" className="ui-btn ui-btn--primary" style={{ marginTop: 12 }} onClick={handleOpenCreate}>
                <Plus size={16} />
                Create first department
              </button>
            )}
          </div>
        ) : view === 'cards' ? (
          <div className="dp-grid">
            {departments.map((dept) => (
              <article key={dept.department_id} className={`dp-card ${dept.is_active ? '' : 'is-inactive'}`}>
                <header className="dp-card-head">
                  <span className="dp-mark">{(dept.department_name || 'D').slice(0, 1).toUpperCase()}</span>
                  <div className="dp-card-title">
                    <b>{dept.department_name}</b>
                    <span className="dp-code">{dept.department_code}</span>
                  </div>
                  <StatusChip status={dept.is_active ? 'Active' : 'Inactive'} tone={dept.is_active ? 'ok' : 'muted'} />
                </header>
                <p className={`dp-desc ${dept.description ? '' : 'is-empty'}`} title={dept.description || 'No description provided'}>
                  {dept.description || 'No description'}
                </p>
                {renderMembers(dept)}
                <div className="dp-card-meta" title="Support hours (SLA clock) — change in Ticket Management → Support Hours">
                  <span className={`ui-chip ${dept.business_hours_is_24x7 ? 'ui-chip--ok' : 'ui-chip--muted'}`}>
                    <Clock4 size={12} /> {hoursLabel(dept)}
                  </span>
                  {dept.handover_policy && dept.handover_policy !== 'NONE' && (
                    <span className="ui-chip ui-chip--info">Handover on</span>
                  )}
                  <span className="dp-created">
                    {dept.created_at ? new Date(dept.created_at).toLocaleDateString() : '—'}
                  </span>
                </div>
                <footer className="dp-card-foot">{renderActions(dept)}</footer>
              </article>
            ))}
          </div>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Description</th>
                  <th>Members</th>
                  <th>Support hours</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept.department_id}>
                    <td>
                      <div className="ui-cell-main">
                        <span className="dp-mark dp-mark--sm">{(dept.department_name || 'D').slice(0, 1).toUpperCase()}</span>
                        <span className="ui-cell-text">
                          <b>{dept.department_name}</b>
                          <small className="dp-mono">{dept.department_code}</small>
                        </span>
                      </div>
                    </td>
                    <td className="dp-desc-cell" title={dept.description || 'No description provided'}>
                      {dept.description || <i className="ui-muted">No description</i>}
                    </td>
                    <td>{renderMembers(dept)}</td>
                    <td>
                      {hoursLabel(dept)}
                      {dept.handover_policy && dept.handover_policy !== 'NONE' ? <small className="ui-muted"> · handover on</small> : null}
                    </td>
                    <td><StatusChip status={dept.is_active ? 'Active' : 'Inactive'} tone={dept.is_active ? 'ok' : 'muted'} /></td>
                    <td className="ui-muted">{dept.created_at ? new Date(dept.created_at).toLocaleDateString() : '—'}</td>
                    <td>{renderActions(dept, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {departments.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={pagination?.totalPages || 1}
            totalItems={pagination?.total ?? departments.length}
            limit={pageSize}
            onPageChange={(page) => setCurrentPage(page)}
            onLimitChange={(newLimit) => {
              setPageSize(newLimit);
              setCurrentPage(1);
            }}
          />
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={isModalOpen}
        onClose={handleCloseModal}
        title={editingDepartment ? 'Edit department' : 'Create new department'}
        subtitle={editingDepartment
          ? `Update properties for "${editingDepartment.department_name}"`
          : 'Add a new internal department for platform operations.'}
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--ghost" onClick={handleCloseModal} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" form="dp-form" className="ui-btn ui-btn--primary" disabled={isSubmitting}>
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              {editingDepartment ? 'Save changes' : 'Create department'}
            </button>
          </>
        )}
      >
        <form id="dp-form" onSubmit={handleSubmit} className="dp-form" noValidate>
          <label className="ui-field">
            <span>Department name <em className="dp-req">*</em></span>
            <input
              type="text"
              required
              className={`ui-input ${fieldError('department_name') ? 'is-invalid' : ''}`}
              value={formData.department_name}
              onChange={handleNameChange}
              placeholder="e.g. Technical Support, Billing, Customer Success"
            />
            {fieldError('department_name') && <small className="ui-field-error">{fieldError('department_name')}</small>}
          </label>

          <label className="ui-field">
            <span className="dp-field-label">
              Department code <em className="dp-req">*</em>
              {editingDepartment ? (
                <span className="ui-chip ui-chip--muted"><Lock size={11} /> Permanent code</span>
              ) : isAutoCode ? (
                <span className="dp-auto">Auto-generated</span>
              ) : null}
            </span>
            <input
              type="text"
              required
              disabled={Boolean(editingDepartment)}
              className={`ui-input dp-mono ${fieldError('department_code') ? 'is-invalid' : ''}`}
              value={formData.department_code}
              onChange={handleCodeChange}
              placeholder="e.g. support, technical, billing"
            />
            <small className="ui-muted">
              {editingDepartment
                ? 'Department code is an immutable system identifier and cannot be modified after creation.'
                : 'Unique code using lowercase letters, numbers, hyphens, and underscores.'}
            </small>
            {fieldError('department_code') && <small className="ui-field-error">{fieldError('department_code')}</small>}
          </label>

          <label className="ui-field">
            <span className="dp-field-label">
              Description
              <small className="ui-muted">{formData.description.length}/500</small>
            </span>
            <textarea
              rows={3}
              maxLength={500}
              className={`ui-input ${fieldError('description') ? 'is-invalid' : ''}`}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Brief description of responsibilities and scope…"
            />
            {fieldError('description') && <small className="ui-field-error">{fieldError('description')}</small>}
          </label>

          <label className="dp-toggle">
            <input
              type="checkbox"
              checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
            />
            <span>
              <b>Active department</b>
              <small>Active departments are available for operational workflows and ticket routing.</small>
            </span>
          </label>
        </form>
      </Modal>

      {/* Department Members Management Modal */}
      <DepartmentMembersModal />
    </div>
  );
}
