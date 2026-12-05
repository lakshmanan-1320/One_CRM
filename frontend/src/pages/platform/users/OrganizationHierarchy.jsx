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
import { useSearchParams } from 'react-router-dom';
import { isReportingViolation, levelLabel } from '../../../features/roles/roleHierarchy';
import { useHierarchyStore } from '../../../features/hierarchy/store/useHierarchyStore';
import hierarchyService from '../../../features/hierarchy/services/hierarchyService';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import './org-hierarchy.css';

const roleWithLevel = (user) =>
  Number(user?.hierarchy_level) > 0
    ? `${levelLabel(user.hierarchy_level)} · ${user.role_name || user.role}`
    : user?.role_name || user?.role;

const ViolationBadge = ({ user }) =>
  user?.reporting_violation ? (
    <span
      title="Existing reporting line where the manager is not more senior. Preserved as-is; reassign to resolve."
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, color: 'var(--pa-bad, #b91c1c)', background: 'var(--pa-bad-bg, #fef2f2)', border: '1px solid var(--pa-bad-line, #fecaca)', padding: '2px 6px', borderRadius: 4 }}
    >
      <AlertTriangle size={10} /> Seniority violation
    </span>
  ) : null;

export default function OrganizationHierarchy() {
  // Tree and Matrix are tabs of one page (Hierarchy Tree permission); the tab
  // is kept in the URL (?view=matrix) so refresh and links preserve it.
  const [searchParams, setSearchParams] = useSearchParams();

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
  const activeTab = searchParams.get('view') === 'matrix' ? 'matrix' : 'tree';
  const setActiveTab = (tab) => setSearchParams(tab === 'matrix' ? { view: 'matrix' } : {}, { replace: true });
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
            <div style={{ fontSize: 10, color: 'var(--pa-accent-fg, #f26b38)', background: 'var(--pa-accent-tint, #fff7ed)', border: '1px solid var(--pa-accent-line, #fed7aa)', padding: '2px 6px', borderRadius: 4, fontWeight: 700, marginBottom: 8 }}>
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
    <div className="ui-page org-hierarchy-page">
      <PageHeader
        icon={GitFork}
        crumbs={['Platform', 'Organization hierarchy', 'Tree']}
        title="Organization hierarchy"
        subtitle="Visualize reporting lines and cross-functional manager assignments."
        actions={(
          <button type="button" onClick={loadData} disabled={isLoading} className="ui-btn ui-btn--secondary">
            <RefreshCw size={15} className={isLoading ? 'spin' : ''} />
            Refresh
          </button>
        )}
      />

      {/* ── Metric strip (dynamically computed) ─────────────────────────────── */}
      <div className="org-metrics-grid">
        {[
          { key: 'totalEmployees', icon: Users, val: metrics.totalEmployees, lbl: 'Total employees' },
          { key: 'reportingManagers', icon: UserCheck, val: metrics.reportingManagers, lbl: 'Reporting managers' },
          { key: 'directReports', icon: Crown, val: metrics.directReports, lbl: `Direct reports to ${metrics.rootTitle}` },
          { key: 'departments', icon: Folder, val: metrics.totalDepartments, lbl: 'Departments' },
        ].map((card) => (
          <div className="org-metric-card" key={card.key}>
            <div className="org-metric-icon-box">
              <card.icon size={18} />
            </div>
            <div>
              <div className="org-metric-val">{card.val}</div>
              <div className="org-metric-lbl">{card.lbl}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── View switcher, filters and content ──────────────────────────────── */}
      <div className="ui-card ui-card--flush org-control-card">
        <div className="org-filters-bar">
          <SegmentedTabs
            size="sm"
            label="Hierarchy views"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'tree', label: 'Tree view', icon: GitFork },
              { value: 'matrix', label: 'Matrix view', icon: Layers },
            ]}
          />
          <div className="ui-search org-search-box">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search name, email, role…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search people"
            />
          </div>
          <select
            className="ui-select org-dept-select"
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            aria-label="Department"
          >
            <option value="all">All departments</option>
            {departments.map((dept) => (
              <option key={dept.department_id} value={dept.department_id}>
                {dept.department_name}
              </option>
            ))}
          </select>
          <div className="org-counter-badge">
            <b>{filteredUsers.length}</b> / {effectiveUsers.length} employees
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
                            <div style={{ fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
                              {user.platform_user_name}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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
                          <span style={{ color: 'var(--pa-text-4, #94a3b8)', fontSize: 12 }}>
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
                            <span style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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
                          <span style={{ fontSize: 11, color: 'var(--pa-text-4, #94a3b8)', fontStyle: 'italic', paddingRight: 6 }}>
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
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
                    Edit Reporting Manager
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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

            <div style={{ margin: '14px 0 16px', padding: 12, background: 'var(--pa-fill-1, #f8fafc)', borderRadius: 8, border: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="matrix-avatar" style={{ width: 36, height: 36, fontSize: 13 }}>
                {getInitials(targetUser.platform_user_name)}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--pa-text-1, #0f172a)' }}>
                  {targetUser.platform_user_name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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
              <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
                    Member Details & Direct Reports
                  </h3>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--pa-text-3, #64748b)' }}>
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
                      <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--pa-text-1, #0f172a)' }}>
                        {directsUser.platform_user_name}
                      </h4>
                      <span className="org-card-status" style={{ margin: 0 }}>
                        <span className="status-dot" /> ACTIVE
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--pa-text-3, #64748b)', marginTop: 2 }}>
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
                        <span style={{ fontSize: 11, color: 'var(--pa-text-4, #94a3b8)' }}>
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
                  <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
                    Direct Reports ({directsList.length})
                  </h4>
                  <span style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
                    Members assigned directly under {directsUser.platform_user_name}
                  </span>
                </div>

                {directsList.length === 0 ? (
                  <div className="directs-empty-box">
                    <div className="directs-empty-icon">
                      <Users size={24} color="#94a3b8" />
                    </div>
                    <h5 style={{ margin: '6px 0 2px', fontSize: 14, fontWeight: 700, color: 'var(--pa-text-1, #0f172a)' }}>
                      No Direct Reports
                    </h5>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--pa-text-3, #64748b)' }}>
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
                              <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--pa-text-1, #0f172a)' }}>
                                {direct.platform_user_name}
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)' }}>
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

    </div>
  );
}
