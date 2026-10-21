/**
 * frontend/src/pages/platform/users/OrganizationHierarchy.jsx
 *
 * Org Chart / Manager Matrix
 * Styled with Unified-CRM Brand Colors (--accent: #f26b38 One CRM Orange).
 * - 4 Metric Stat Cards (Total Employees, Reporting Managers, Direct Reports to Admin, Departments)
 * - View Switcher: Tree View & Matrix View
 * - Department Filter & Search Bar
 * - Top-down branching Org Chart Tree with connector lines and expand/collapse
 * - Super Admin designated as Platform Root Executive (cannot report to anyone)
 * - Direct "Change Manager" action on cards and inline in Matrix View
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  GitFork,
  Users,
  UserCheck,
  Building2,
  Folder,
  Search,
  RefreshCw,
  Pencil,
  ChevronDown,
  ChevronUp,
  X,
  Loader2,
  Check,
  Layers,
  ArrowRight,
  Shield,
  Crown,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';
import useAuthStore from '../../../store/useAuthStore';
import { canAccessPath, isReportingViolation, levelLabel } from '../../../features/roles/roleHierarchy';
import { useHierarchyStore } from '../../../features/hierarchy/store/useHierarchyStore';
import hierarchyService from '../../../features/hierarchy/services/hierarchyService';

const VIEW_PATHS = { tree: '/platform/hierarchy/tree', matrix: '/platform/hierarchy/matrix' };

const roleWithLevel = (user) =>
  Number(user?.hierarchy_level) > 0
    ? `${levelLabel(user.hierarchy_level)} · ${user.role_name || user.role}`
    : user?.role_name || user?.role;

const ViolationBadge = ({ user }) =>
  user?.reporting_violation ? (
    <span
      title="Existing reporting line where the manager is not more senior. Preserved as-is; reassign to resolve."
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', padding: '2px 6px', borderRadius: 4 }}
    >
      <AlertTriangle size={10} /> Seniority violation
    </span>
  ) : null;

export default function OrganizationHierarchy({ view = 'tree' }) {
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.user);
  const panel = useAuthStore((state) => state.panel);
  const navigation = useAuthStore((state) => state.navigation);
  const visibleTabs = Object.keys(VIEW_PATHS).filter((tab) =>
    canAccessPath(navigation, VIEW_PATHS[tab], authUser, panel)
  );

  const {
    tree,
    isLoading,
    isSubmitting,
    error,
    fetchHierarchyTree,
    updateReportsTo,
  } = useHierarchyStore();

  const [allUsers, setAllUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  // Tree and Matrix are separate permissioned pages; the route decides the view.
  const activeTab = view === 'matrix' ? 'matrix' : 'tree';
  const setActiveTab = (tab) => navigate(VIEW_PATHS[tab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('all');
  const [collapsedNodes, setCollapsedNodes] = useState({});

  // Quick edit modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [targetUser, setTargetUser] = useState(null);
  const [newReportsToId, setNewReportsToId] = useState('');

  // Direct reports & member details modal state
  const [isDirectsModalOpen, setIsDirectsModalOpen] = useState(false);
  const [directsUser, setDirectsUser] = useState(null);

  const loadData = async () => {
    fetchHierarchyTree();
    try {
      const [users, depts] = await Promise.all([
        hierarchyService.getPlatformUsers().catch(() => []),
        hierarchyService.getPlatformDepartments(false).catch(() => []),
      ]);
      if (Array.isArray(users) && users.length > 0) {
        setAllUsers(users);
      }
      if (Array.isArray(depts) && depts.length > 0) {
        setDepartments(depts);
      }
      // If directs modal is open, keep directsUser in sync with latest data
      setDirectsUser((prev) => {
        if (!prev) return null;
        return (users || []).find((u) => u.platform_user_id === prev.platform_user_id) || prev;
      });
    } catch (err) {
      console.warn('[OrganizationHierarchy] Data fetch note:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Resilient fallback: extract all users from tree if allUsers is not yet loaded
  const effectiveUsers = useMemo(() => {
    if (allUsers.length > 0) return allUsers;
    const list = [];
    const seen = new Set();
    const traverse = (node) => {
      if (!node || seen.has(node.platform_user_id)) return;
      seen.add(node.platform_user_id);
      list.push(node);
      if (Array.isArray(node.children)) {
        node.children.forEach(traverse);
      }
    };
    tree.forEach(traverse);
    return list;
  }, [allUsers, tree]);

  // Compute Metrics
  const metrics = useMemo(() => {
    const totalEmployees = effectiveUsers.length;
    // Users who have at least one person reporting to them
    const reportingManagers = new Set(
      effectiveUsers.map((u) => u.reports_to_id).filter(Boolean)
    ).size;
    // Dynamic root executive (super_admin or top-level user with no manager)
    const rootExecutive =
      effectiveUsers.find((u) => u.role === 'super_admin') ||
      effectiveUsers.find((u) => !u.reports_to_id) ||
      null;

    const rootTitle =
      rootExecutive?.role_name ||
      (rootExecutive?.role === 'super_admin' ? 'Super Admin' : rootExecutive?.platform_user_name) ||
      'Super Admin';

    // Direct reports to Root Executive (includes explicitly assigned + unassigned defaults)
    const directReports = rootExecutive
      ? effectiveUsers.filter(
          (u) =>
            u.platform_user_id !== rootExecutive.platform_user_id &&
            (u.reports_to_id === rootExecutive.platform_user_id || !u.reports_to_id)
        ).length
      : 0;
    const totalDepartments = departments.length;

    return {
      totalEmployees,
      reportingManagers,
      directReports,
      totalDepartments,
      rootTitle,
    };
  }, [effectiveUsers, departments]);

  const toggleCollapse = (nodeId) => {
    setCollapsedNodes((prev) => ({
      ...prev,
      [nodeId]: !prev[nodeId],
    }));
  };

  const handleOpenEdit = (user, e) => {
    if (e) e.stopPropagation();
    if (user.role === 'super_admin') {
      toast.info('Super Admin is the platform root owner and does not report to anyone.');
      return;
    }
    setTargetUser(user);
    setNewReportsToId(user.reports_to_id || '');
    setIsEditModalOpen(true);
  };

  const handleOpenDirectsModal = (user, e) => {
    if (e) e.stopPropagation();
    setDirectsUser(user);
    setIsDirectsModalOpen(true);
  };

  const handleSaveReportsTo = async (e) => {
    if (e) e.preventDefault();
    if (!targetUser) return;

    const res = await updateReportsTo(
      targetUser.platform_user_id,
      newReportsToId || null
    );

    if (res.success) {
      toast.success(`Updated reporting manager for ${targetUser.platform_user_name}.`);
      setIsEditModalOpen(false);
      setTargetUser(null);
      await loadData();
    } else {
      toast.error(res.error || 'Failed to update reporting manager.');
    }
  };

  // Filtered Tree & Matrix data
  const filteredUsers = useMemo(() => {
    return effectiveUsers.filter((user) => {
      const matchesSearch =
        !searchQuery.trim() ||
        user.platform_user_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.platform_user_email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.role?.toLowerCase().includes(searchQuery.toLowerCase());

      const userDepts = Array.isArray(user.departments) ? user.departments : [];
      const matchesDept =
        selectedDeptId === 'all' ||
        userDepts.some((d) => d.department_id === selectedDeptId);

      return matchesSearch && matchesDept;
    });
  }, [effectiveUsers, searchQuery, selectedDeptId]);

  // Initials Avatar
  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  // Direct reports of the currently selected user for the details modal
  const directsList = useMemo(() => {
    if (!directsUser) return [];
    const isSuperAdmin = directsUser.role === 'super_admin';
    return effectiveUsers.filter((u) =>
      isSuperAdmin
        ? u.platform_user_id !== directsUser.platform_user_id &&
          (u.reports_to_id === directsUser.platform_user_id || !u.reports_to_id)
        : u.reports_to_id === directsUser.platform_user_id
    );
  }, [effectiveUsers, directsUser]);

  // Current direct manager of directsUser
  const currentDirectsManager = useMemo(() => {
    if (!directsUser || directsUser.role === 'super_admin') return null;
    const superAdmin = effectiveUsers.find((u) => u.role === 'super_admin');
    if (directsUser.reports_to_id) {
      return effectiveUsers.find((u) => u.platform_user_id === directsUser.reports_to_id) || superAdmin;
    }
    return superAdmin;
  }, [effectiveUsers, directsUser]);

  // Upward escalation / reporting chain for directsUser
  const directsReportingChain = useMemo(() => {
    if (!directsUser) return [];
    const chain = [];
    let cur = directsUser;
    const visited = new Set();
    while (cur && cur.reports_to_id && !visited.has(cur.platform_user_id)) {
      visited.add(cur.platform_user_id);
      const parent = effectiveUsers.find((u) => u.platform_user_id === cur.reports_to_id);
      if (parent) {
        chain.unshift(parent);
        cur = parent;
      } else {
        break;
      }
    }
    const superAdmin = effectiveUsers.find((u) => u.role === 'super_admin');
    if (
      superAdmin &&
      directsUser.role !== 'super_admin' &&
      !chain.some((u) => u.platform_user_id === superAdmin.platform_user_id)
    ) {
      chain.unshift(superAdmin);
    }
    return chain;
  }, [effectiveUsers, directsUser]);

  // Top-Down Org Chart Tree Node Component
  const OrgTreeNode = ({ node }) => {
    const isCollapsed = Boolean(collapsedNodes[node.platform_user_id]);
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const depts = Array.isArray(node.departments) ? node.departments : [];
    const initials = getInitials(node.platform_user_name);
    const isSuperAdmin = node.role === 'super_admin';

    return (
      <li className="org-tree-node">
        <div className={`org-card ${isSuperAdmin ? 'org-card-root' : ''}`}>
          {/* Top Avatar Circle */}
          <div className="org-card-avatar">
            {initials}
          </div>

          {/* Top-Right Action Buttons: Eye (Details) + Edit / Crown */}
          <div className="org-card-actions-top">
            <button
              type="button"
              className="org-card-action-btn"
              title="View member details and direct reports"
              onClick={(e) => handleOpenDirectsModal(node, e)}
            >
              <Eye size={12} />
            </button>
            {isSuperAdmin ? (
              <div className="org-card-crown-badge" title="Root Platform Executive">
                <Crown size={12} color="#f26b38" />
              </div>
            ) : (
              <button
                type="button"
                className="org-card-action-btn"
                title="Edit reporting manager"
                onClick={(e) => handleOpenEdit(node, e)}
              >
                <Pencil size={12} />
              </button>
            )}
          </div>

          {/* Member Name */}
          <div className="org-card-name">
            {node.platform_user_name}
          </div>

          {/* Role / Designation */}
          <div className="org-card-role">
            {isSuperAdmin ? 'Root Platform Executive' : roleWithLevel(node)}
          </div>

          {/* Department Tag */}
          <div className="org-card-dept">
            {depts.length > 0
              ? depts.map((d) => d.department_name).join(', ')
              : (isSuperAdmin ? 'Platform HQ' : 'General')}
          </div>

          {/* Status Badge */}
          <div className="org-card-status">
            <span className="status-dot" /> ACTIVE
          </div>

          {node.reporting_violation && (
            <div style={{ marginBottom: 8 }}><ViolationBadge user={node} /></div>
          )}

          {!isSuperAdmin && !node.reports_to_id && (
            <div style={{ fontSize: 10, color: '#f26b38', background: '#fff7ed', border: '1px solid #fed7aa', padding: '2px 6px', borderRadius: 4, fontWeight: 700, marginBottom: 8 }}>
              Reports to Super Admin
            </div>
          )}

          {/* Subordinates Pill Button */}
          {hasChildren && (
            <button
              type="button"
              className="org-card-children-pill"
              onClick={() => toggleCollapse(node.platform_user_id)}
            >
              {isCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>{node.children.length} direct</span>
            </button>
          )}
        </div>

        {/* Branch into Children */}
        {hasChildren && !isCollapsed && (
          <ul>
            {node.children.map((child) => (
              <OrgTreeNode key={child.platform_user_id} node={child} />
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="org-hierarchy-page">
      {/* ── Top Header ────────────────────────────────────────────────────────── */}
      <div className="org-page-header">
        <div className="org-header-left">
          <div className="org-header-icon-box">
            <GitFork size={22} color="#ffffff" />
          </div>
          <div>
            <h1 className="org-page-title">{activeTab === 'matrix' ? 'Hierarchy Matrix' : 'Hierarchy Tree'}</h1>
            <p className="org-page-subtitle">
              Visualize reporting hierarchy and cross-functional manager assignments
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={isLoading}
          className="org-refresh-btn"
        >
          <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ── Metric Summary Cards (4 Cards, Dynamically Computed) ──────────────── */}
      <div className="org-metrics-grid">
        {[
          {
            key: 'totalEmployees',
            icon: Users,
            val: metrics.totalEmployees,
            lbl: 'Total Employees',
          },
          {
            key: 'reportingManagers',
            icon: UserCheck,
            val: metrics.reportingManagers,
            lbl: 'Reporting Managers',
          },
          {
            key: 'directReports',
            icon: Crown,
            val: metrics.directReports,
            lbl: `Direct Reports to ${metrics.rootTitle}`,
          },
          {
            key: 'departments',
            icon: Folder,
            val: metrics.totalDepartments,
            lbl: 'Departments',
          },
        ].map((card) => (
          <div className="org-metric-card" key={card.key}>
            <div className="org-metric-icon-box">
              <card.icon size={20} color="#f26b38" />
            </div>
            <div className="org-metric-val">{card.val}</div>
            <div className="org-metric-lbl">{card.lbl}</div>
          </div>
        ))}
      </div>

      {/* ── Tab Switcher & Filter Bar ─────────────────────────────────────────── */}
      <div className="org-control-card">
        {/* Tab Buttons */}
        <div className="org-tabs-bar">
          {visibleTabs.includes('tree') && (
          <button
            type="button"
            className={`org-tab-btn ${activeTab === 'tree' ? 'active' : ''}`}
            onClick={() => setActiveTab('tree')}
          >
            <GitFork size={15} />
            <span>Tree View</span>
          </button>
          )}

          {visibleTabs.includes('matrix') && (
          <button
            type="button"
            className={`org-tab-btn ${activeTab === 'matrix' ? 'active' : ''}`}
            onClick={() => setActiveTab('matrix')}
          >
            <Layers size={15} />
            <span>Matrix View</span>
          </button>
          )}
        </div>

        {/* Filter Inputs */}
        <div className="org-filters-bar">
          <div className="org-search-box">
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              placeholder="Search name, email, role..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="org-dept-select"
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
          >
            <option value="all">All Departments</option>
            {departments.map((dept) => (
              <option key={dept.department_id} value={dept.department_id}>
                {dept.department_name}
              </option>
            ))}
          </select>

          <div className="org-counter-badge">
            {filteredUsers.length} / {effectiveUsers.length} employees
          </div>
        </div>

        {/* ── Content View ───────────────────────────────────────────────────── */}
        {activeTab === 'tree' ? (
          /* Tree View */
          <div className="org-tree-canvas">
            {isLoading && tree.length === 0 ? (
              <div className="org-empty-state">
                <Loader2 size={32} className="spin" color="#f26b38" />
                <p>Loading organization tree...</p>
              </div>
            ) : tree.length === 0 ? (
              <div className="org-empty-state">
                <GitFork size={42} color="#cbd5e1" />
                <h3>No hierarchy configured yet</h3>
                <p>Assign reporting managers to platform users to generate the org chart.</p>
              </div>
            ) : (
              <div className="org-tree-wrapper">
                <ul className="org-tree-root">
                  {tree.map((rootNode) => (
                    <OrgTreeNode key={rootNode.platform_user_id} node={rootNode} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          /* Matrix View (Clean Table with Pencil Editing and Eye Icon Directs) */
          <div className="org-matrix-table-wrapper">
            <table className="org-matrix-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Portal Role</th>
                  <th>Department</th>
                  <th>Reports To (Manager)</th>
                  <th>Direct Reports</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => {
                  const userDepts = Array.isArray(user.departments) ? user.departments : [];
                  const isSuperAdmin = user.role === 'super_admin';
                  // Count direct reports for this user (for superAdmin, includes directly assigned + unassigned)
                  const directCount = effectiveUsers.filter((u) =>
                    isSuperAdmin
                      ? u.platform_user_id !== user.platform_user_id &&
                        (u.reports_to_id === user.platform_user_id || !u.reports_to_id)
                      : u.reports_to_id === user.platform_user_id
                  ).length;

                  return (
                    <tr key={user.platform_user_id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div className="matrix-avatar">
                            {getInitials(user.platform_user_name)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>
                              {user.platform_user_name}
                            </div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              {user.platform_user_email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="matrix-role-pill">
                          {roleWithLevel(user)}
                        </span>
                        {user.reporting_violation && (
                          <div style={{ marginTop: 4 }}><ViolationBadge user={user} /></div>
                        )}
                      </td>

                      <td>
                        {userDepts.length > 0 ? (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {userDepts.map((d) => (
                              <span key={d.department_id} className="matrix-dept-pill">
                                {d.department_name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 12 }}>
                            {isSuperAdmin ? 'Platform HQ' : 'Unassigned'}
                          </span>
                        )}
                      </td>

                      {/* Clean Reports To Display (Super Admin shown as manager if not explicitly assigned) */}
                      <td>
                        {isSuperAdmin ? (
                          <span className="matrix-root-tag">
                            <Crown size={12} color="#f26b38" /> Platform Root Executive
                          </span>
                        ) : (() => {
                          const superAdmin = effectiveUsers.find((u) => u.role === 'super_admin');
                          const manager = user.reports_to_id
                            ? effectiveUsers.find((u) => u.platform_user_id === user.reports_to_id)
                            : superAdmin;

                          if (manager) {
                            return (
                              <div className="matrix-mgr-cell">
                                <div className="matrix-mgr-avatar">
                                  {getInitials(manager.platform_user_name)}
                                </div>
                                <div>
                                  <div className="matrix-mgr-name">
                                    {manager.platform_user_name}
                                  </div>
                                  <div className="matrix-mgr-sub">
                                    {manager.role === 'super_admin' ? 'Super Admin' : (manager.role_name || manager.role)}
                                  </div>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <span style={{ fontSize: 12, color: '#64748b' }}>
                              Super Admin
                            </span>
                          );
                        })()}
                      </td>

                      {/* Direct Reports Column with View Eye Icon Button */}
                      <td>
                        <button
                          type="button"
                          className="matrix-directs-btn"
                          title={`View direct reports and details for ${user.platform_user_name}`}
                          onClick={(e) => handleOpenDirectsModal(user, e)}
                        >
                          <Eye size={13} color="#f26b38" />
                          <span>{directCount} direct{directCount === 1 ? '' : 's'}</span>
                        </button>
                      </td>

                      {/* Actions Column: Edit Pencil */}
                      <td style={{ textAlign: 'right' }}>
                        {!isSuperAdmin ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="matrix-action-btn"
                              title="Edit reporting manager"
                              onClick={(e) => handleOpenEdit(user, e)}
                            >
                              <Pencil size={13} />
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic', paddingRight: 6 }}>
                            Root
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Edit Manager Modal ────────────────────────────────────────────────── */}
      {isEditModalOpen && targetUser && (
        <div className="org-modal-backdrop">
          <div className="org-modal-card">
            <div className="org-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="org-header-icon-box" style={{ width: 34, height: 34, borderRadius: 8 }}>
                  <Pencil size={16} color="#ffffff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                    Edit Reporting Manager
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                    Assign direct supervisor for {targetUser.platform_user_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="org-modal-close"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ margin: '14px 0 16px', padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="matrix-avatar" style={{ width: 36, height: 36, fontSize: 13 }}>
                {getInitials(targetUser.platform_user_name)}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                  {targetUser.platform_user_name}
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {targetUser.platform_user_email} • <span style={{ fontWeight: 600 }}>{roleWithLevel(targetUser)}</span>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveReportsTo}>
              <label className="org-modal-label">
                Reports To (Direct Manager)
                <select
                  className="org-modal-select"
                  value={newReportsToId}
                  onChange={(e) => setNewReportsToId(e.target.value)}
                >
                  <option value="">— Super Admin (Platform Root Executive) —</option>
                  {effectiveUsers
                    .filter((u) => u.platform_user_id !== targetUser.platform_user_id && u.role !== 'super_admin')
                    .filter((u) =>
                      // Only active, strictly more senior users — plus the current manager so a
                      // preserved legacy line is still shown.
                      u.platform_user_id === targetUser.reports_to_id ||
                      ((u.platform_user_status || 'active') === 'active' &&
                        !isReportingViolation(targetUser.hierarchy_level, u.hierarchy_level))
                    )
                    .map((mgr) => (
                      <option key={mgr.platform_user_id} value={mgr.platform_user_id}>
                        {mgr.platform_user_name} ({roleWithLevel(mgr)})
                        {isReportingViolation(targetUser.hierarchy_level, mgr.hierarchy_level) ? ' — current, not senior' : ''}
                      </option>
                    ))}
                </select>
              </label>
              <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
                Only users at a more senior level than {targetUser.role_name || targetUser.role} ({levelLabel(targetUser.hierarchy_level)}) are listed.
              </p>

              <div className="org-modal-actions">
                <button
                  type="button"
                  className="org-btn-secondary"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="org-btn-primary"
                >
                  {isSubmitting ? <Loader2 size={15} className="spin" /> : null}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Direct Reports & Member Details Modal (View Eye Icon) ─────────────── */}
      {isDirectsModalOpen && directsUser && (
        <div className="org-modal-backdrop" onClick={() => setIsDirectsModalOpen(false)}>
          <div
            className="org-directs-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="org-directs-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="org-header-icon-box" style={{ width: 36, height: 36, borderRadius: 10 }}>
                  <Eye size={18} color="#ffffff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
                    Member Details & Direct Reports
                  </h3>
                  <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
                    Reporting structure and direct subordinates
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDirectsModalOpen(false)}
                className="org-modal-close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="org-directs-modal-body">
              {/* Member Profile Hero */}
              <div className="directs-member-hero">
                <div className="directs-hero-main">
                  <div className="directs-hero-avatar">
                    {getInitials(directsUser.platform_user_name)}
                  </div>
                  <div className="directs-hero-info">
                    <div className="directs-hero-name-row">
                      <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                        {directsUser.platform_user_name}
                      </h4>
                      <span className="org-card-status" style={{ margin: 0 }}>
                        <span className="status-dot" /> ACTIVE
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>
                      {directsUser.platform_user_email}
                    </div>
                    <div className="directs-hero-tags">
                      <span className="matrix-role-pill">
                        {directsUser.role_name || directsUser.role}
                      </span>
                      {Array.isArray(directsUser.departments) && directsUser.departments.length > 0 ? (
                        directsUser.departments.map((d) => (
                          <span key={d.department_id} className="matrix-dept-pill">
                            {d.department_name}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: 11, color: '#94a3b8' }}>
                          {directsUser.role === 'super_admin' ? 'Platform HQ' : 'No Department Assigned'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Manager Assignment Box */}
                <div className="directs-manager-box">
                  <div className="directs-mgr-box-label">Reports To (Direct Manager)</div>
                  <div className="directs-mgr-box-content">
                    {directsUser.role === 'super_admin' ? (
                      <span className="matrix-root-tag">
                        <Crown size={12} color="#f26b38" /> Platform Root Executive
                      </span>
                    ) : currentDirectsManager ? (
                      <div className="directs-mgr-box-user">
                        <div className="matrix-mgr-avatar">
                          {getInitials(currentDirectsManager.platform_user_name)}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div className="matrix-mgr-name">{currentDirectsManager.platform_user_name}</div>
                          <div className="matrix-mgr-sub">({currentDirectsManager.role_name || currentDirectsManager.role})</div>
                        </div>
                        <button
                          type="button"
                          className="directs-mgr-edit-link"
                          title="Edit reporting manager"
                          onClick={(e) => handleOpenEdit(directsUser, e)}
                        >
                          <Pencil size={11} /> Change
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span className="matrix-direct-admin-tag">Direct to Admin</span>
                        <button
                          type="button"
                          className="directs-mgr-edit-link"
                          title="Assign reporting manager"
                          onClick={(e) => handleOpenEdit(directsUser, e)}
                        >
                          <Pencil size={11} /> Assign Manager
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Upward Reporting Chain */}
              <div className="directs-chain-section">
                <div className="directs-chain-title">Reporting Hierarchy Path</div>
                <div className="directs-chain-flow">
                  {directsReportingChain.map((mgr) => (
                    <React.Fragment key={mgr.platform_user_id}>
                      <span className="directs-chain-node">
                        {mgr.role === 'super_admin' ? (
                          <Crown size={12} color="#f26b38" />
                        ) : (
                          <UserCheck size={12} color="#f26b38" />
                        )}
                        <span>{mgr.platform_user_name}</span>
                      </span>
                      <ArrowRight size={13} color="#cbd5e1" />
                    </React.Fragment>
                  ))}
                  <span className="directs-chain-node active">
                    <span className="chain-dot-active" />
                    <span>{directsUser.platform_user_name} (Current)</span>
                  </span>
                </div>
              </div>

              {/* Direct Reports List */}
              <div className="directs-list-section">
                <div className="directs-list-header">
                  <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Direct Reports ({directsList.length})
                  </h4>
                  <span style={{ fontSize: 12, color: '#64748b' }}>
                    Members assigned directly under {directsUser.platform_user_name}
                  </span>
                </div>

                {directsList.length === 0 ? (
                  <div className="directs-empty-box">
                    <div className="directs-empty-icon">
                      <Users size={24} color="#94a3b8" />
                    </div>
                    <h5 style={{ margin: '6px 0 2px', fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                      No Direct Reports
                    </h5>
                    <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
                      No employees are currently assigned to report to {directsUser.platform_user_name}.
                    </p>
                  </div>
                ) : (
                  <div className="directs-cards-grid">
                    {directsList.map((direct) => {
                      const directDepts = Array.isArray(direct.departments) ? direct.departments : [];
                      const subCount = allUsers.filter(
                        (u) => u.reports_to_id === direct.platform_user_id
                      ).length;

                      return (
                        <div key={direct.platform_user_id} className="direct-card-item">
                          <div className="direct-card-left">
                            <div className="matrix-avatar" style={{ width: 38, height: 38, fontSize: 13 }}>
                              {getInitials(direct.platform_user_name)}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                                {direct.platform_user_name}
                              </div>
                              <div style={{ fontSize: 12, color: '#64748b' }}>
                                {direct.platform_user_email}
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                                <span className="matrix-role-pill">
                                  {direct.role_name || direct.role}
                                </span>
                                {directDepts.map((d) => (
                                  <span key={d.department_id} className="matrix-dept-pill">
                                    {d.department_name}
                                  </span>
                                ))}
                                {subCount > 0 && (
                                  <span className="sub-count-badge">
                                    {subCount} direct{subCount === 1 ? '' : 's'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="direct-card-actions">
                            <button
                              type="button"
                              className="direct-action-btn view"
                              title="Inspect direct reports for this member"
                              onClick={() => setDirectsUser(direct)}
                            >
                              <Eye size={12} />
                              <span>View Team</span>
                            </button>
                            <button
                              type="button"
                              className="direct-action-btn edit"
                              title="Reassign reporting manager"
                              onClick={(e) => handleOpenEdit(direct, e)}
                            >
                              <Pencil size={12} />
                              <span>Reassign</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="org-directs-modal-footer">
              {directsUser.role !== 'super_admin' && (
                <button
                  type="button"
                  className="org-btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={(e) => handleOpenEdit(directsUser, e)}
                >
                  <Pencil size={13} />
                  <span>Change Manager for {directsUser.platform_user_name}</span>
                </button>
              )}
              <button
                type="button"
                className="org-btn-primary"
                onClick={() => setIsDirectsModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CSS Styles ────────────────────────────────────────────────────────── */}
      <style>{`
        .org-hierarchy-page {
          width: 100%;
          max-width: 100%;
          margin: 0;
          padding: 0 28px 40px;
          box-sizing: border-box;
          font-family: inherit;
        }

        /* Top Header */
        .org-page-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 22px;
          flex-wrap: wrap;
          gap: 12px;
        }
        .org-header-left {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .org-header-icon-box {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: #f26b38;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 10px rgba(242, 107, 56, 0.28);
        }
        .org-page-title {
          margin: 0;
          font-size: 22px;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: -0.02em;
        }
        .org-page-subtitle {
          margin: 3px 0 0;
          font-size: 13.5px;
          color: #64748b;
        }
        .org-refresh-btn {
          height: 38px;
          padding: 0 16px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          transition: all 0.15s ease;
        }
        .org-refresh-btn:hover {
          background: #f8fafc;
          border-color: #94a3b8;
        }

        /* 4 Metrics Grid */
        .org-metrics-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 18px;
          margin-bottom: 24px;
        }
        @media (max-width: 900px) {
          .org-metrics-grid {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        .org-metric-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 18px 20px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
        }
        .org-metric-icon-box {
          margin-bottom: 12px;
        }
        .org-metric-val {
          font-size: 28px;
          font-weight: 800;
          color: #0f172a;
          line-height: 1;
        }
        .org-metric-lbl {
          font-size: 13px;
          font-weight: 600;
          color: #64748b;
          margin-top: 6px;
        }

        /* Control Card */
        .org-control-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 20px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
        }

        /* Tabs Bar */
        .org-tabs-bar {
          display: flex;
          gap: 8px;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 12px;
          margin-bottom: 16px;
        }
        .org-tab-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 8px 16px;
          border-radius: 8px;
          border: none;
          background: transparent;
          color: #64748b;
          font-size: 13.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .org-tab-btn:hover {
          color: #0f172a;
          background: #f8fafc;
        }
        .org-tab-btn.active {
          color: #f26b38;
          background: #fff7ed;
          font-weight: 700;
        }

        /* Filters Bar */
        .org-filters-bar {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 24px;
          flex-wrap: wrap;
        }
        .org-search-box {
          position: relative;
          display: flex;
          align-items: center;
          flex: 1;
          min-width: 240px;
        }
        .org-search-box svg {
          position: absolute;
          left: 12px;
        }
        .org-search-box input {
          width: 100%;
          height: 38px;
          padding: 0 12px 0 36px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          font-size: 13px;
        }
        .org-dept-select {
          height: 38px;
          padding: 0 14px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          font-size: 13px;
          background: #ffffff;
          font-weight: 500;
        }
        .org-counter-badge {
          font-size: 12.5px;
          font-weight: 700;
          color: #64748b;
          background: #f1f5f9;
          padding: 6px 12px;
          border-radius: 8px;
        }

        /* ── Tree View Layout with Connecting Lines ─────────────────────────── */
        .org-tree-canvas {
          width: 100%;
          min-height: 480px;
          overflow-x: auto;
          padding: 20px 10px;
          box-sizing: border-box;
        }
        .org-tree-wrapper {
          display: flex;
          justify-content: center;
          min-width: fit-content;
          margin: 0 auto;
        }

        .org-tree-root, .org-tree-root ul {
          display: flex;
          justify-content: center;
          margin: 0;
          padding: 0;
          position: relative;
          list-style: none;
        }

        .org-tree-root ul {
          padding-top: 24px;
        }

        .org-tree-node {
          position: relative;
          padding: 24px 14px 0 14px;
          display: flex;
          flex-direction: column;
          align-items: center;
        }

        /* Connector Lines */
        .org-tree-node::before, .org-tree-node::after {
          content: '';
          position: absolute;
          top: 0;
          right: 50%;
          border-top: 2px solid #cbd5e1;
          width: 50%;
          height: 24px;
        }
        .org-tree-node::after {
          right: auto;
          left: 50%;
          border-left: 2px solid #cbd5e1;
        }

        .org-tree-node:only-child::after,
        .org-tree-node:only-child::before {
          display: none;
        }
        .org-tree-node:only-child {
          padding-top: 0;
        }

        .org-tree-node:first-child::before {
          border: 0 none;
        }
        .org-tree-node:last-child::after {
          border: 0 none;
        }

        .org-tree-node:first-child::after {
          border-radius: 8px 0 0 0;
        }
        .org-tree-node:last-child::before {
          border-right: 2px solid #cbd5e1;
          border-radius: 0 8px 0 0;
        }

        /* Downward vertical stem from parent card to children */
        .org-tree-root ul::before {
          content: '';
          position: absolute;
          top: 0;
          left: 50%;
          border-left: 2px solid #cbd5e1;
          height: 24px;
          width: 0;
        }

        /* Org Card Style (matching reference design) */
        .org-card {
          width: 220px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-top: 4px solid #f26b38; /* One CRM orange accent */
          border-radius: 12px;
          padding: 16px 14px 14px;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          position: relative;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .org-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.08);
        }

        .org-card-root {
          border-top-color: #f26b38;
          box-shadow: 0 4px 16px rgba(242, 107, 56, 0.15);
        }

        .org-card-avatar {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: #f26b38;
          color: #ffffff;
          font-weight: 800;
          font-size: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 10px;
          box-shadow: 0 2px 6px rgba(242, 107, 56, 0.35);
        }

        .org-card-actions-top {
          position: absolute;
          top: 10px;
          right: 10px;
          display: flex;
          align-items: center;
          gap: 5px;
        }

        .org-card-action-btn {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .org-card-action-btn:hover {
          color: #f26b38;
          border-color: #f26b38;
          background: #fff7ed;
        }

        .org-card-crown-badge {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          background: #fff7ed;
          border: 1px solid #fed7aa;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .org-card-name {
          font-size: 14.5px;
          font-weight: 700;
          color: #0f172a;
          margin-bottom: 2px;
        }
        .org-card-role {
          font-size: 12px;
          font-weight: 600;
          color: #64748b;
          margin-bottom: 2px;
        }
        .org-card-dept {
          font-size: 11px;
          color: #94a3b8;
          margin-bottom: 8px;
        }
        .org-card-status {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 10.5px;
          font-weight: 700;
          color: #15803d;
          background: #dcfce7;
          padding: 2px 8px;
          border-radius: 999px;
          margin-bottom: 10px;
        }
        .status-dot {
          width: 5px;
          height: 5px;
          border-radius: 50%;
          background: #16a34a;
        }

        .org-card-children-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 700;
          color: #f26b38;
          background: #fff7ed;
          border: 1px solid #fed7aa;
          padding: 3px 10px;
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .org-card-children-pill:hover {
          background: #ffedd5;
        }

        /* ── Matrix Table View ─────────────────────────────────────────────── */
        .org-matrix-table-wrapper {
          overflow-x: auto;
          margin-top: 10px;
        }
        .org-matrix-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
        }
        .org-matrix-table th {
          background: #f8fafc;
          padding: 12px 16px;
          font-size: 12px;
          text-transform: uppercase;
          color: #64748b;
          font-weight: 700;
          letter-spacing: 0.04em;
          border-bottom: 1px solid #e2e8f0;
        }
        .org-matrix-table td {
          padding: 14px 16px;
          border-bottom: 1px solid #f1f5f9;
          font-size: 13.5px;
          vertical-align: middle;
        }
        .matrix-avatar {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: #f26b38;
          color: #ffffff;
          font-weight: 700;
          font-size: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .matrix-role-pill {
          display: inline-flex;
          padding: 3px 8px;
          border-radius: 6px;
          font-size: 11.5px;
          font-weight: 700;
          background: #f1f5f9;
          color: #334155;
        }
        .matrix-dept-pill {
          font-size: 11px;
          font-weight: 600;
          padding: 2px 7px;
          border-radius: 4px;
          background: #eff6ff;
          color: #1d4ed8;
        }
        .matrix-root-tag {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 12px;
          font-weight: 700;
          background: #fff7ed;
          color: #f26b38;
          border: 1px solid #fed7aa;
        }
        .matrix-mgr-cell {
          display: flex;
          align-items: center;
          gap: 9px;
        }
        .matrix-mgr-avatar {
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: #fff7ed;
          color: #f26b38;
          border: 1px solid #fed7aa;
          font-size: 11px;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .matrix-mgr-name {
          font-size: 13px;
          font-weight: 600;
          color: #0f172a;
          line-height: 1.2;
        }
        .matrix-mgr-sub {
          font-size: 11px;
          color: #64748b;
          line-height: 1.2;
        }
        .matrix-direct-admin-tag {
          display: inline-flex;
          align-items: center;
          font-size: 11.5px;
          font-weight: 700;
          color: #b45309;
          background: #fef3c7;
          border: 1px solid #fde68a;
          padding: 3px 8px;
          border-radius: 6px;
        }
        .matrix-directs-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 11px;
          border-radius: 8px;
          border: 1px solid #fed7aa;
          background: #fff7ed;
          color: #ea580c;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .matrix-directs-btn:hover {
          background: #ffedd5;
          border-color: #fdba74;
          transform: translateY(-1px);
          box-shadow: 0 2px 6px rgba(242, 107, 56, 0.18);
        }
        .matrix-action-btn {
          width: 32px;
          height: 32px;
          border-radius: 7px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .matrix-action-btn:hover {
          color: #f26b38;
          border-color: #f26b38;
          background: #fff7ed;
        }

        /* ── Modal Common ───────────────────────────────────────────────────── */
        .org-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          backdrop-filter: blur(2px);
          padding: 16px;
          box-sizing: border-box;
        }
        .org-modal-card {
          background: #ffffff;
          border-radius: 12px;
          padding: 24px;
          width: 440px;
          max-width: 90vw;
          box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
        }
        .org-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
        }
        .org-modal-close {
          border: none;
          background: transparent;
          cursor: pointer;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4px;
          border-radius: 6px;
        }
        .org-modal-close:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .org-modal-label {
          display: grid;
          gap: 6px;
          font-size: 13px;
          font-weight: 600;
          color: #334155;
        }
        .org-modal-select {
          height: 40px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          padding: 0 12px;
          font-size: 13.5px;
          background: #ffffff;
        }
        .org-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-top: 22px;
        }
        .org-btn-secondary {
          padding: 8px 16px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          cursor: pointer;
          font-size: 13.5px;
          font-weight: 600;
          color: #334155;
          transition: all 0.15s ease;
        }
        .org-btn-secondary:hover {
          background: #f8fafc;
          border-color: #94a3b8;
        }
        .org-btn-primary {
          padding: 8px 20px;
          border-radius: 8px;
          border: none;
          background: #f26b38;
          color: #ffffff;
          cursor: pointer;
          font-size: 13.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          box-shadow: 0 2px 6px rgba(242, 107, 56, 0.35);
          transition: all 0.15s ease;
        }
        .org-btn-primary:hover {
          background: #e05524;
        }

        /* ── Direct Reports Details Modal ───────────────────────────────────── */
        .org-directs-modal-card {
          background: #ffffff;
          border-radius: 14px;
          width: 660px;
          max-width: 92vw;
          max-height: 88vh;
          display: flex;
          flex-direction: column;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.2);
          overflow: hidden;
          animation: modalFadeIn 0.18s ease-out;
        }
        @keyframes modalFadeIn {
          from { opacity: 0; transform: scale(0.97); }
          to { opacity: 1; transform: scale(1); }
        }
        .org-directs-modal-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 18px 24px;
          border-bottom: 1px solid #f1f5f9;
        }
        .org-directs-modal-body {
          padding: 20px 24px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .org-directs-modal-footer {
          padding: 14px 24px;
          border-top: 1px solid #f1f5f9;
          display: flex;
          justify-content: flex-end;
          align-items: center;
          gap: 10px;
          background: #fafafa;
        }

        /* Member Hero */
        .directs-member-hero {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .directs-hero-main {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .directs-hero-avatar {
          width: 50px;
          height: 50px;
          border-radius: 50%;
          background: #f26b38;
          color: #ffffff;
          font-weight: 800;
          font-size: 17px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 10px rgba(242, 107, 56, 0.28);
          flex-shrink: 0;
        }
        .directs-hero-info {
          flex: 1;
        }
        .directs-hero-name-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .directs-hero-tags {
          display: flex;
          gap: 6px;
          align-items: center;
          flex-wrap: wrap;
          margin-top: 6px;
        }

        /* Manager Box Inside Hero */
        .directs-manager-box {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 10px 14px;
        }
        .directs-mgr-box-label {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          color: #64748b;
          letter-spacing: 0.03em;
          margin-bottom: 6px;
        }
        .directs-mgr-box-content {
          display: flex;
          align-items: center;
        }
        .directs-mgr-box-user {
          display: flex;
          align-items: center;
          gap: 10px;
          width: 100%;
        }
        .directs-mgr-edit-link {
          border: none;
          background: #fff7ed;
          color: #ea580c;
          border: 1px solid #fed7aa;
          padding: 3px 8px;
          border-radius: 6px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin-left: auto;
          transition: all 0.15s ease;
        }
        .directs-mgr-edit-link:hover {
          background: #ffedd5;
          border-color: #fdba74;
        }

        /* Reporting Chain Section */
        .directs-chain-section {
          background: #ffffff;
          border: 1px dashed #cbd5e1;
          border-radius: 10px;
          padding: 12px 16px;
        }
        .directs-chain-title {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          color: #64748b;
          letter-spacing: 0.03em;
          margin-bottom: 8px;
        }
        .directs-chain-flow {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .directs-chain-node {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 6px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          font-size: 12px;
          font-weight: 600;
          color: #334155;
        }
        .directs-chain-node.active {
          background: #fff7ed;
          border-color: #fed7aa;
          color: #ea580c;
          font-weight: 700;
        }
        .chain-dot-active {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #f26b38;
        }

        /* Direct Reports Section */
        .directs-list-section {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .directs-list-header {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          flex-wrap: wrap;
          gap: 6px;
        }
        .directs-empty-box {
          padding: 36px 20px;
          text-align: center;
          background: #f8fafc;
          border: 1px dashed #cbd5e1;
          border-radius: 10px;
        }
        .directs-empty-icon {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: #e2e8f0;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 8px;
        }
        .directs-cards-grid {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .direct-card-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          border-radius: 10px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          transition: all 0.15s ease;
        }
        .direct-card-item:hover {
          border-color: #fed7aa;
          box-shadow: 0 4px 12px rgba(242, 107, 56, 0.08);
        }
        .direct-card-left {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .sub-count-badge {
          font-size: 11px;
          font-weight: 700;
          color: #ea580c;
          background: #fff7ed;
          border: 1px solid #fed7aa;
          padding: 2px 7px;
          border-radius: 4px;
        }
        .direct-card-actions {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .direct-action-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #475569;
          transition: all 0.15s ease;
        }
        .direct-action-btn.view:hover {
          background: #fff7ed;
          border-color: #fed7aa;
          color: #ea580c;
        }
        .direct-action-btn.edit:hover {
          background: #f8fafc;
          border-color: #94a3b8;
          color: #0f172a;
        }

        .org-empty-state {
          padding: 80px 20px;
          text-align: center;
          color: #64748b;
        }
        .org-empty-state h3 {
          margin: 10px 0 4px;
          color: #0f172a;
          font-size: 16px;
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
