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
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useDepartmentStore } from '../../../features/departments/store/useDepartmentStore';
import DepartmentMembersModal from './DepartmentMembersModal';
import Pagination from '../../../components/ui/Pagination';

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
            Platform Departments
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Manage Super Admin internal departments for ticket assignment, support escalations, and technical routing.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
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
          <span>New Department</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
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
            <Layers size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Total Departments</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{stats.total}</div>
          </div>
        </div>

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
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Active</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#047857' }}>{stats.active}</div>
          </div>
        </div>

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
              color: '#94a3b8',
            }}
          >
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Inactive</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#64748b' }}>{stats.inactive}</div>
          </div>
        </div>
      </div>

      {/* Main Content Card */}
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
            padding: '20px 24px',
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', flex: 1 }}>
            {/* Search Box */}
            <div style={{ position: 'relative', width: '320px', maxWidth: '100%' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search departments or code..."
                style={{
                  width: '100%',
                  height: '42px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  padding: '0 14px 0 38px',
                  fontSize: '14px',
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
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Filter Tabs */}
            <div
              style={{
                display: 'inline-flex',
                background: '#f1f5f9',
                padding: '3px',
                borderRadius: '9px',
                gap: '2px',
              }}
            >
              {[
                { key: 'all', label: `All (${stats.total})` },
                { key: 'active', label: `Active (${stats.active})` },
                { key: 'inactive', label: `Inactive (${stats.inactive})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '7px',
                    fontSize: '13px',
                    fontWeight: statusFilter === tab.key ? '700' : '500',
                    background: statusFilter === tab.key ? '#ffffff' : 'transparent',
                    color: statusFilter === tab.key ? '#0f172a' : '#64748b',
                    boxShadow: statusFilter === tab.key ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.1s ease',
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
            onClick={() => fetchDepartments({
              page: currentPage,
              limit: pageSize,
              search: searchQuery,
              status: statusFilter,
              includeInactive: true,
            })}
            disabled={isLoading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 16px',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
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

        {/* Table View */}
        {isLoading && departments.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px', color: '#2563eb' }} />
            <div style={{ fontSize: '15px', fontWeight: '600' }}>Loading platform departments...</div>
          </div>
        ) : departments.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <Building2 size={44} color="#cbd5e1" style={{ margin: '0 auto 14px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
              {searchQuery || statusFilter !== 'all'
                ? 'No departments match your filter'
                : 'No departments created yet'}
            </div>
            <p style={{ fontSize: '14px', margin: '0 0 20px', color: '#94a3b8' }}>
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search criteria or status filter.'
                : 'Get started by creating your first department (e.g. Support, Technical, Billing).'}
            </p>
            {!searchQuery && statusFilter === 'all' && (
              <button
                type="button"
                onClick={handleOpenCreate}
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
                + Create First Department
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Department
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Code
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Description
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Members
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Status
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Created
                  </th>
                  <th style={{ padding: '14px 20px', fontSize: '12.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => {
                  const isToggling = togglingId === dept.department_id;
                  return (
                    <tr
                      key={dept.department_id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.1s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#fcfdfe')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Name */}
                      <td style={{ padding: '16px 20px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '8px',
                              background: dept.is_active ? '#e0f2fe' : '#f1f5f9',
                              color: dept.is_active ? '#0369a1' : '#94a3b8',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: '700',
                              fontSize: '14px',
                            }}
                          >
                            {(dept.department_name || 'D').slice(0, 1).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: '700', color: '#0f172a', fontSize: '14.5px' }}>
                              {dept.department_name}
                            </div>
                            <div style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'monospace' }}>
                              ID: {dept.department_id.slice(0, 8)}...
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Code */}
                      <td style={{ padding: '16px 20px' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            background: '#f1f5f9',
                            color: '#334155',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          {dept.department_code}
                        </span>
                      </td>

                      {/* Description */}
                      <td style={{ padding: '16px 20px', maxWidth: '500px' }}>
                        <div
                          style={{
                            fontSize: '13.5px',
                            color: dept.description ? '#475569' : '#94a3b8',
                            fontStyle: dept.description ? 'normal' : 'italic',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={dept.description || 'No description provided'}
                        >
                          {dept.description || 'No description'}
                        </div>
                      </td>

                      {/* Members Count Indicator */}
                      <td style={{ padding: '16px 20px' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: '8px',
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            fontSize: '12.5px',
                            fontWeight: '600',
                            color: '#1e293b',
                          }}
                          title={`${dept.active_member_count || 0} active out of ${dept.total_member_count || 0} total members`}
                        >
                          <Users size={13} color="#2563eb" />
                          <span>{dept.active_member_count || 0} active</span>
                          <span style={{ color: '#94a3b8', fontWeight: '400' }}>
                            / {dept.total_member_count || 0} total
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td style={{ padding: '16px 20px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: '12px',
                            fontSize: '12px',
                            fontWeight: '700',
                            background: dept.is_active ? '#dcfce7' : '#f1f5f9',
                            color: dept.is_active ? '#15803d' : '#64748b',
                            border: dept.is_active ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: dept.is_active ? '#16a34a' : '#94a3b8',
                            }}
                          />
                          {dept.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <div style={{ marginTop: '6px', fontSize: '11.5px', color: '#475569' }} title="Support hours (SLA clock) — change in Ticket Management → Support Hours">
                          {dept.business_hours_is_24x7 ? (
                            <span style={{ fontWeight: 700, color: '#047857' }}>24×7</span>
                          ) : (
                            dept.business_hours_name || 'Default hours'
                          )}
                          {dept.handover_policy && dept.handover_policy !== 'NONE' ? ' · handover on' : ''}
                        </div>
                      </td>

                      {/* Created */}
                      <td style={{ padding: '16px 20px', fontSize: '13px', color: '#64748b' }}>
                        {dept.created_at ? new Date(dept.created_at).toLocaleDateString() : '—'}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          {/* Manage Members Button */}
                          <button
                            type="button"
                            onClick={() => openMemberModal(dept)}
                            title="Manage Department Members & Workload"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '6px 13px',
                              borderRadius: '8px',
                              background: '#eff6ff',
                              border: '1px solid #bfdbfe',
                              color: '#1d4ed8',
                              fontSize: '12.5px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <Users size={13} />
                            <span>Manage Members</span>
                          </button>

                          {/* Edit Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(dept)}
                            title="Edit Department Details"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#475569',
                              fontSize: '12.5px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <Edit2 size={13} />
                            <span>Edit</span>
                          </button>

                          {/* Toggle Active / Inactive Button */}
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(dept)}
                            disabled={isToggling}
                            title={dept.is_active ? 'Deactivate Department' : 'Activate Department'}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              background: dept.is_active ? '#fef2f2' : '#f0fdf4',
                              border: dept.is_active ? '1px solid #fecaca' : '1px solid #bbf7d0',
                              color: dept.is_active ? '#b91c1c' : '#15803d',
                              fontSize: '12.5px',
                              fontWeight: '600',
                              cursor: isToggling ? 'not-allowed' : 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            {isToggling ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Power size={13} />
                            )}
                            <span>{dept.is_active ? 'Deactivate' : 'Activate'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Reusable Pagination */}
            <Pagination
              page={currentPage}
              totalPages={pagination?.totalPages || 1}
              totalItems={pagination?.total ?? departments.length}
              limit={pageSize}
              onPageChange={(page) => setCurrentPage(page)}
              onLimitChange={(newLimit) => {
                setPageSize(newLimit);
                setCurrentPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          role="presentation"
          onMouseDown={(e) => e.target === e.currentTarget && handleCloseModal()}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'grid',
            placeItems: 'center',
            padding: '20px',
            background: 'rgba(13, 18, 28, 0.65)',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            className="card"
            style={{
              width: 'min(100%, 540px)',
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>
                  {editingDepartment ? 'Edit Department' : 'Create New Department'}
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                  {editingDepartment
                    ? `Update properties for "${editingDepartment.department_name}"`
                    : 'Add a new internal department for platform operations.'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                disabled={isSubmitting}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748b',
                  background: '#f1f5f9',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmit} style={{ padding: '24px', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gap: '18px' }}>
                {/* Department Name */}
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '13.5px',
                      fontWeight: '700',
                      color: '#334155',
                      marginBottom: '6px',
                    }}
                  >
                    Department Name <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.department_name}
                    onChange={handleNameChange}
                    placeholder="e.g. Technical Support, Billing, Customer Success"
                    style={{
                      width: '100%',
                      height: '42px',
                      borderRadius: '8px',
                      border: `1px solid ${formValidation.department_name || fieldErrors.department_name ? '#ef4444' : '#cbd5e1'
                        }`,
                      padding: '0 14px',
                      fontSize: '14px',
                      outline: 'none',
                    }}
                  />
                  {(formValidation.department_name || fieldErrors.department_name) && (
                    <div style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                      {formValidation.department_name || fieldErrors.department_name}
                    </div>
                  )}
                </div>

                {/* Department Code */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label
                      style={{
                        fontSize: '13.5px',
                        fontWeight: '700',
                        color: '#334155',
                      }}
                    >
                      Department Code <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    {editingDepartment ? (
                      <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: '2px 8px', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                        <Lock size={11} color="#64748b" /> Permanent Code
                      </span>
                    ) : isAutoCode ? (
                      <span style={{ fontSize: '11.5px', color: '#2563eb', fontWeight: '600' }}>
                        Auto-generated
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingDepartment)}
                    value={formData.department_code}
                    onChange={handleCodeChange}
                    placeholder="e.g. support, technical, billing"
                    style={{
                      width: '100%',
                      height: '42px',
                      borderRadius: '8px',
                      border: `1px solid ${formValidation.department_code || fieldErrors.department_code ? '#ef4444' : '#cbd5e1'}`,
                      padding: '0 14px',
                      fontSize: '14px',
                      fontFamily: 'monospace',
                      outline: 'none',
                      backgroundColor: editingDepartment ? '#f8fafc' : '#ffffff',
                      color: editingDepartment ? '#64748b' : '#0f172a',
                      cursor: editingDepartment ? 'not-allowed' : 'text',
                    }}
                  />
                  <div style={{ fontSize: '12px', color: editingDepartment ? '#64748b' : '#94a3b8', marginTop: '4px' }}>
                    {editingDepartment
                      ? 'Department code is an immutable system identifier and cannot be modified after creation.'
                      : 'Unique code using lowercase letters, numbers, hyphens, and underscores.'}
                  </div>
                  {(formValidation.department_code || fieldErrors.department_code) && (
                    <div style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                      {formValidation.department_code || fieldErrors.department_code}
                    </div>
                  )}
                </div>

                {/* Description */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label
                      style={{
                        fontSize: '13.5px',
                        fontWeight: '700',
                        color: '#334155',
                      }}
                    >
                      Description
                    </label>
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                      {formData.description.length}/500
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Brief description of responsibilities and scope..."
                    style={{
                      width: '100%',
                      borderRadius: '8px',
                      border: `1px solid ${formValidation.description || fieldErrors.description ? '#ef4444' : '#cbd5e1'
                        }`,
                      padding: '10px 14px',
                      fontSize: '14px',
                      outline: 'none',
                      resize: 'vertical',
                    }}
                  />
                  {(formValidation.description || fieldErrors.description) && (
                    <div style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                      {formValidation.description || fieldErrors.description}
                    </div>
                  )}
                </div>

                {/* Active Status Checkbox */}
                <div
                  style={{
                    background: '#f8fafc',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent, #f26b38)' }}
                    />
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>
                        Active Department
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#64748b' }}>
                        Active departments are available for operational workflows and ticket routing.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Form Buttons */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '12px',
                  marginTop: '28px',
                  paddingTop: '16px',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: '600',
                    color: '#64748b',
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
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
                    padding: '10px 24px',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: '700',
                    color: '#ffffff',
                    background: isSubmitting ? '#94a3b8' : 'var(--accent, #f26b38)',
                    border: 'none',
                    boxShadow: isSubmitting ? 'none' : '0 4px 12px rgba(242, 107, 56, 0.25)',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSubmitting && <Loader2 size={16} className="animate-spin" />}
                  <span>{editingDepartment ? 'Save Changes' : 'Create Department'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Department Members Management Modal */}
      <DepartmentMembersModal />
    </div>
  );
}
