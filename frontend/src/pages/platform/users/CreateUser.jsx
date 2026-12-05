import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Eye, EyeOff, GitFork, Search, Loader2, AlertTriangle, Users as UsersIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import useAuthStore from '../../../store/useAuthStore';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import Modal from '../../../components/ui/Modal';
import Avatar from '../../../components/ui/Avatar';
import Pagination from '../../../components/ui/Pagination';
import './users.css';
import {
  SUPER_ADMIN_ROLE,
  assignableRoles,
  groupRolesByLevel,
  isReportingViolation,
  levelLabel,
} from '../../../features/roles/roleHierarchy';

const ACTIONS = ['view', 'create', 'edit', 'delete'];

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: '',
  userId: '',
  reports_to_platform_user_id: '',
  reports_to_id: '',
  department_id: '',
  max_workload: 5,
  is_eligible_for_assignment: true,
  selections: {},
};

export default function CreateUser() {
  const panel = useAuthStore((state) => state.panel);
  const authUser = useAuthStore((state) => state.user);
  const navigation = useAuthStore((state) => state.navigation);
  const isSuperAdmin = panel === 'super_admin' || authUser?.role === 'super_admin';
  const canViewDepartments = navigation.some(
    (menu) => menu.key === 'departments' && (menu.subItems || []).some((item) => item.key === 'all_departments')
  );

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [hierarchy, setHierarchy] = useState([]);
  const [access, setAccess] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [expandedMenus, setExpandedMenus] = useState({});
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [permissionConfigTouched, setPermissionConfigTouched] = useState(false);
  // Role/manager snapshot when the edit modal opened (to detect level changes).
  const [original, setOriginal] = useState(null);
  const [managerNotice, setManagerNotice] = useState('');
  const [confirmLevelChange, setConfirmLevelChange] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const visibleUsers = useMemo(() => {
    return users.filter((user) => {
      const roleCodes = [user.role, user.role_code, user.role_name]
        .map((role) => String(role || '').toLowerCase().replace(/[^a-z]/g, ''));
      return !roleCodes.includes('superadmin');
    });
  }, [users]);

  // Directory search / status filter (client-side, over the loaded list).
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleUsers.filter((user) => {
      if (statusFilter !== 'all' && (user.platform_user_status === 'active') !== (statusFilter === 'active')) return false;
      if (!q) return true;
      return `${user.platform_user_name} ${user.platform_user_email} ${user.role_name || user.role}`.toLowerCase().includes(q);
    });
  }, [visibleUsers, query, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const pageUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);

  const load = async () => {
    setLoading(true);
    const requests = [
      axiosClient.get('/platform/users'),
      axiosClient.get('/platform/roles'),
      axiosClient.get('/platform/access/catalog'),
    ];
    if (isSuperAdmin) {
      requests.push(axiosClient.get('/platform/access'));
      requests.push(axiosClient.get('/platform/departments?includeInactive=false'));
    } else if (canViewDepartments) {
      requests.push(axiosClient.get('/platform/departments?includeInactive=false'));
    }

    const results = await Promise.allSettled(requests);
    const failures = [];
    const applyResult = (result, setter, fallbackMessage) => {
      if (result.status === 'fulfilled') setter(result.value.data?.data || []);
      else failures.push(result.reason.response?.data?.error?.message || fallbackMessage);
    };

    applyResult(results[0], setUsers, 'Unable to load platform users.');
    applyResult(results[1], setRoles, 'Unable to load platform roles.');
    applyResult(results[2], setHierarchy, 'Unable to load the access menu.');
    if (isSuperAdmin) {
      applyResult(results[3], setAccess, 'Unable to load saved access settings.');
      applyResult(results[4], setDepartments, 'Unable to load departments.');
    } else if (canViewDepartments) {
      applyResult(results[3], setDepartments, 'Unable to load departments.');
    }

    const uniqueFailures = [...new Set(failures)];
    if (uniqueFailures.length) toast.error(uniqueFailures.join('; '));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [isSuperAdmin, canViewDepartments]);

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  const roleByCode = useMemo(
    () => Object.fromEntries(roles.map((role) => [role.role_code, role])),
    [roles]
  );

  // Active, ranked roles junior to the actor. When editing, keep the user's
  // current role selectable even if it is no longer assignable (preserves data).
  const roleOptions = useMemo(() => {
    const options = assignableRoles(roles, authUser, panel);
    if (editing && original?.role && !options.some((r) => r.role_code === original.role)) {
      const current = roleByCode[original.role] || { role_code: original.role, role_name: original.role, hierarchy_level: 0 };
      return [...options, { ...current, isCurrentOnly: true }];
    }
    return options;
  }, [roles, roleByCode, authUser, panel, editing, original]);

  // New users default to the most junior assignable role.
  const defaultRoleCode = useMemo(() => {
    const options = assignableRoles(roles, authUser, panel);
    return options.length ? options[options.length - 1].role_code : '';
  }, [roles, authUser, panel]);

  const selectedRole = roleByCode[form.role] || null;
  const selectedLevel = Number(selectedRole?.hierarchy_level) || 0;
  const isSuperAdminRole = form.role === SUPER_ADMIN_ROLE;

  /** Active users strictly more senior than `level` (Super Admin is the empty option). */
  const managerCandidatesFor = (level, userId = form.userId) =>
    users.filter(
      (user) =>
        user.platform_user_id !== userId &&
        user.role !== SUPER_ADMIN_ROLE &&
        user.platform_user_status === 'active' &&
        !isReportingViolation(level, user.hierarchy_level)
    );

  const managerCandidates = useMemo(() => {
    const candidates = managerCandidatesFor(selectedLevel);
    // Keep a preserved legacy manager visible while the role is unchanged.
    const currentManagerId = original?.managerId;
    if (
      editing &&
      currentManagerId &&
      form.role === original.role &&
      !candidates.some((u) => u.platform_user_id === currentManagerId)
    ) {
      const current = users.find((u) => u.platform_user_id === currentManagerId);
      if (current && current.role !== SUPER_ADMIN_ROLE) return [...candidates, { ...current, isLegacy: true }];
    }
    return candidates;
  }, [users, selectedLevel, form.userId, form.role, editing, original]);

  // Direct reports that would no longer be junior after a role change (backend re-checks).
  const directReportConflicts = useMemo(() => {
    if (!editing || !original || form.role === original.role) return [];
    return users.filter(
      (user) =>
        user.reports_to_id === form.userId &&
        isReportingViolation(user.hierarchy_level, selectedLevel) &&
        !isReportingViolation(user.hierarchy_level, original.level)
    );
  }, [users, editing, original, form.role, form.userId, selectedLevel]);

  const changeRole = (roleCode) => {
    const role = roleByCode[roleCode];
    const level = Number(role?.hierarchy_level) || 0;
    const managerId = form.reports_to_id || form.reports_to_platform_user_id;
    let nextManager = managerId;
    let notice = '';

    if (roleCode === SUPER_ADMIN_ROLE && managerId) {
      nextManager = '';
      notice = 'Super Admin is the root of the hierarchy, so the reporting manager was cleared.';
    } else if (managerId && !managerCandidatesFor(level).some((u) => u.platform_user_id === managerId)) {
      const manager = users.find((u) => u.platform_user_id === managerId);
      nextManager = '';
      notice = `${manager?.platform_user_name || 'The selected manager'} is not more senior than ${role?.role_name || roleCode} (${levelLabel(level)}), so the reporting manager was cleared. Choose a new manager.`;
    }

    setManagerNotice(notice);
    setForm((current) => ({
      ...current,
      role: roleCode,
      reports_to_id: nextManager,
      reports_to_platform_user_id: nextManager,
    }));
  };

  const grantsByUser = useMemo(() => {
    return access.reduce((groups, grant) => {
      (groups[grant.platform_user_id] ||= []).push(grant);
      return groups;
    }, {});
  }, [access]);

  const close = (force = false) => {
    if (saving && !force) return;
    setOpen(false);
    setEditing(false);
    setForm(emptyForm);
    setShowPassword(false);
    setExpandedMenus({});
    setPermissionConfigTouched(false);
    setOriginal(null);
    setManagerNotice('');
    setConfirmLevelChange(null);
  };

  const startNew = () => {
    setEditing(false);
    const managerId = isSuperAdmin ? '' : authUser?.platform_user_id || '';
    setForm({
      ...emptyForm,
      role: defaultRoleCode,
      reports_to_platform_user_id: managerId,
      reports_to_id: managerId,
    });
    setOriginal(null);
    setManagerNotice('');
    setShowPassword(false);
    setExpandedMenus({});
    setPermissionConfigTouched(false);
    setOpen(true);
  };

  const startEdit = (user) => {
    const selections = {};
    const expanded = {};
    const userGrants = grantsByUser[user.platform_user_id] || [];
    (userGrants.length ? userGrants : user.menu_access || []).forEach((grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key}`;
      (selections[key] ||= []).push(grant.action_code);
      expanded[grant.menu_key] = true;
    });

    const department = Array.isArray(user.departments)
      ? user.departments.find((item) => item.is_active && item.department_is_active) || user.departments[0]
      : null;

    const managerId = user.reports_to_id || user.reports_to_platform_user_id || '';

    setEditing(true);
    setOriginal({
      role: user.role,
      level: Number(roleByCode[user.role]?.hierarchy_level ?? user.hierarchy_level) || 0,
      managerId: managerId || null,
    });
    setManagerNotice('');
    setForm({
      name: user.platform_user_name,
      email: user.platform_user_email,
      password: '',
      role: user.role,
      userId: user.platform_user_id,
      reports_to_platform_user_id: managerId,
      reports_to_id: managerId,
      department_id: department?.department_id || '',
      max_workload: department?.max_workload || 5,
      is_eligible_for_assignment: department ? department.is_eligible !== false : true,
      selections,
    });
    setShowPassword(false);
    setExpandedMenus(expanded);
    setPermissionConfigTouched(false);
    setOpen(true);
  };

  const toggleMenu = (menu) => {
    const isExpanded = !!expandedMenus[menu.key];
    if (isExpanded) {
      setPermissionConfigTouched(true);
      setExpandedMenus((current) => ({ ...current, [menu.key]: false }));
      setForm((current) => {
        const selections = { ...current.selections };
        menu.subItems.forEach((subItem) => delete selections[`${menu.key}.${subItem.key}`]);
        return { ...current, selections };
      });
    } else {
      setExpandedMenus((current) => ({ ...current, [menu.key]: true }));
    }
  };

  const toggleSubmenu = (menu, subItem) => {
    setPermissionConfigTouched(true);
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selections = { ...current.selections };
      if (Object.hasOwn(selections, key)) delete selections[key];
      else selections[key] = [...ACTIONS];
      return { ...current, selections };
    });
  };

  const toggleStandaloneMenu = (menu) => {
    setPermissionConfigTouched(true);
    const key = `${menu.key}.`;
    setForm((current) => {
      const selections = { ...current.selections };
      if (Object.hasOwn(selections, key)) delete selections[key];
      else selections[key] = [...ACTIONS];
      return { ...current, selections };
    });
  };

  const toggleStandaloneAction = (menu, action) => {
    setPermissionConfigTouched(true);
    const key = `${menu.key}.`;
    setForm((current) => {
      const selected = current.selections[key] || [];
      const actions = selected.includes(action)
        ? selected.filter((item) => item !== action)
        : [...selected, action];
      return { ...current, selections: { ...current.selections, [key]: actions } };
    });
  };

  const toggleAction = (menu, subItem, action) => {
    setPermissionConfigTouched(true);
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selected = current.selections[key] || [];
      const actions = selected.includes(action)
        ? selected.filter((item) => item !== action)
        : [...selected, action];
      return { ...current, selections: { ...current.selections, [key]: actions } };
    });
  };

  const save = async (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2 || !form.email.trim() || !form.role) {
      return toast.error('Enter name, email and role.');
    }
    if (!editing && form.password.length < 8) {
      return toast.error('Password must be at least 8 characters.');
    }

    // Never switch a user's hierarchy level without explicit confirmation.
    if (editing && original && form.role !== original.role && selectedLevel !== original.level) {
      setConfirmLevelChange({
        fromRole: roleByCode[original.role]?.role_name || original.role,
        fromLevel: original.level,
        toRole: selectedRole?.role_name || form.role,
        toLevel: selectedLevel,
      });
      return;
    }
    await performSave();
  };

  const performSave = async () => {
    if (form.name.trim().length < 2 || !form.email.trim() || !form.role) {
      return toast.error('Enter name, email and role.');
    }
    if (!editing && form.password.length < 8) {
      return toast.error('Password must be at least 8 characters.');
    }
    const workload = Number(form.max_workload);
    if (form.department_id && (!Number.isInteger(workload) || workload < 1 || workload > 100)) {
      return toast.error('Workload capacity must be between 1 and 100.');
    }

    const grants = Object.entries(form.selections).flatMap(([key, actions]) => {
      const [menuKey, submenuKey] = key.split('.');
      return actions.map((action) => ({ menuKey, submenuKey: submenuKey || null, action }));
    });

    const chosenManager = form.reports_to_id || form.reports_to_platform_user_id || null;

    const payload = {
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      role: form.role,
      reports_to_id: chosenManager,
      reports_to_platform_user_id: chosenManager,
      department_id: form.department_id || null,
      max_workload: form.department_id ? workload : 5,
      is_eligible_for_assignment: form.is_eligible_for_assignment,
    };
    if (form.password) payload.password = form.password;

    setSaving(true);
    let savedUserId = form.userId;
    try {
      // Only Super Admin can assign platform-level menu permissions.
// Non-Super Admin users must not call the Super Admin-only access endpoint.
      // if (!isSuperAdmin && permissionConfigTouched) {
      //   await axiosClient.put('/platform/access', {
      //     userId: form.userId || '00000000-0000-0000-0000-000000000000',
      //     grants,
      //   });
      // }

      if (editing) {
        await axiosClient.put(`/platform/users/${form.userId}`, payload);
      } else {
        const response = await axiosClient.post('/platform/users', payload);
        const createdUser = response.data?.data || response.data;
        savedUserId = createdUser.platform_user_id;
      }

      if (isSuperAdmin) {
        try {
          if (form.role === 'super_admin') {
            await axiosClient.delete(`/platform/access/${savedUserId}`);
          } else {
            await axiosClient.put('/platform/access', { userId: savedUserId, grants });
          }
        } catch (accessError) {
          const message = accessError.response?.data?.error?.message || 'Unable to save user access.';
          toast.error(
            editing
              ? `User details were saved, but access was not updated: ${message}`
              : `User was created, but access was not saved: ${message}`
          );
          close(true);
          await load();
          return;
        }
      }

      toast.success(
        !isSuperAdmin
          ? editing
            ? 'User updated successfully.'
            : 'User created. Ask a Super Admin to assign menu access.'
          : form.role === 'super_admin'
          ? editing
            ? 'Super Admin updated successfully.'
            : 'Super Admin created successfully.'
          : grants.length
          ? editing
            ? 'User and access updated successfully.'
            : 'User created with access successfully.'
          : editing
          ? 'User saved with no menu access.'
          : 'User created with no menu access.'
      );
      close(true);
      await load();
    } catch (error) {
      // The modal stays open with the user's selections; nothing was applied.
      toast.error(error.response?.data?.error?.message || 'Unable to save user.');
    } finally {
      setSaving(false);
      setConfirmLevelChange(null);
    }
  };

  const toggleStatus = async (user) => {
    const status = user.platform_user_status === 'active' ? 'inactive' : 'active';
    try {
      await axiosClient.patch(`/platform/users/${user.platform_user_id}/status`, { status });
      toast.success(`User is now ${status}.`);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update user status.');
    }
  };

  const removeAccess = async (user) => {
    if (!window.confirm(`Remove all menu access for ${user.platform_user_name}?`)) return;
    try {
      await axiosClient.delete(`/platform/access/${user.platform_user_id}`);
      toast.success('User access removed.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to remove user access.');
    }
  };

  const labelFor = (menuKey, submenuKey) => {
    if (!submenuKey) return hierarchy.find((menu) => menu.key === menuKey)?.label || menuKey;
    return (
      hierarchy
        .find((menu) => menu.key === menuKey)
        ?.subItems.find((subItem) => subItem.key === submenuKey)?.label || submenuKey
    );
  };
  const activeCount = visibleUsers.filter((u) => u.platform_user_status === 'active').length;
  const inDepartments = visibleUsers.filter((u) => (u.departments || []).some((d) => d.is_active !== false)).length;
  const withoutAccess = visibleUsers.filter((u) => !(grantsByUser[u.platform_user_id] || u.menu_access || []).length).length;
  const selectedMenuCount = Object.keys(form.selections).length;

  const groupGrants = (user) => {
    const grants = grantsByUser[user.platform_user_id] || user.menu_access || [];
    return Object.values(grants.reduce((items, grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key || ''}`;
      (items[key] ||= {
        menu: grant.menu_label || hierarchy.find((item) => item.key === grant.menu_key)?.label || grant.menu_key,
        submenu: grant.submenu_label || labelFor(grant.menu_key, grant.submenu_key),
        actions: [],
      }).actions.push(grant.action_code);
      return items;
    }, {}));
  };

  return (
    <div className="ui-page pu-page">
      <PageHeader
        variant="banner"
        icon={UsersIcon}
        crumbs={['Platform', 'User management']}
        title="Platform people"
        subtitle="Super Admin team accounts: roles, reporting lines, department routing and menu access."
        actions={(
          <>
            <Link to="/platform/hierarchy/tree" className="ui-btn ui-btn--secondary pu-banner-link">
              <GitFork size={16} />
              Organization hierarchy
            </Link>
            <button type="button" className="ui-btn ui-btn--invert" onClick={startNew}>
              <Plus size={17} /> Add user
            </button>
          </>
        )}
      />

      <div className="pu-stats">
        <div className="ui-card ui-card--tight pu-stat">
          <span>People</span>
          <b>{visibleUsers.length}</b>
          <small>excluding Super Admins</small>
        </div>
        <div className="ui-card ui-card--tight pu-stat">
          <span>Active</span>
          <b className="pu-ok">{activeCount}</b>
          <div className="ui-progress"><span style={{ width: `${visibleUsers.length ? (activeCount / visibleUsers.length) * 100 : 0}%` }} /></div>
        </div>
        <div className="ui-card ui-card--tight pu-stat">
          <span>In a department queue</span>
          <b>{inDepartments}</b>
          <small>{visibleUsers.length - inDepartments} general accounts</small>
        </div>
        <div className="ui-card ui-card--tight pu-stat">
          <span>Without menu access</span>
          <b className={withoutAccess ? 'pu-warn' : ''}>{withoutAccess}</b>
          <small>{withoutAccess ? 'Assign access to let them sign in usefully' : 'Everyone has access'}</small>
        </div>
      </div>

      <section className="ui-card ui-card--flush pu-directory">
        <div className="pu-toolbar">
          <div className="ui-search">
            <Search size={16} />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email or role…"
              aria-label="Search platform users"
            />
          </div>
          <SegmentedTabs
            size="sm"
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'All', count: visibleUsers.length },
              { value: 'active', label: 'Active', count: activeCount },
              { value: 'inactive', label: 'Inactive', count: visibleUsers.length - activeCount },
            ]}
          />
        </div>

        {loading ? (
          <div className="ui-empty">
            <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
            <span>Loading platform users…</span>
          </div>
        ) : !filteredUsers.length ? (
          <div className="ui-empty">
            <span className="ui-empty-icon"><UsersIcon size={22} /></span>
            <b>{visibleUsers.length ? 'No people match your filter' : 'No platform users yet.'}</b>
            {!visibleUsers.length && (
              <button type="button" className="ui-btn ui-btn--primary" style={{ marginTop: 12 }} onClick={startNew}>
                <Plus size={16} /> Add user
              </button>
            )}
          </div>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table pu-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Department routing</th>
                  <th>Reports to</th>
                  <th>Menu access</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {pageUsers.map((user) => {
                  const groups = groupGrants(user);
                  const userDepts = Array.isArray(user.departments) ? user.departments : [];
                  const activeDept = userDepts.find((d) => d.is_active !== false);
                  const isActive = user.platform_user_status === 'active';
                  const accessTitle = groups
                    .map((item) => `${item.menu}${item.submenu ? ` / ${item.submenu}` : ''}: ${item.actions.map((a) => a[0].toUpperCase() + a.slice(1)).join(', ')}`)
                    .join('\n');

                  return (
                    <tr key={user.platform_user_id} className={isActive ? '' : 'is-inactive'}>
                      <td>
                        <div className="ui-cell-main">
                          <Avatar name={user.platform_user_name} />
                          <span className="ui-cell-text">
                            <b>{user.platform_user_name}</b>
                            <small>{user.platform_user_email}</small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="pu-role">
                          {Number(user.hierarchy_level) > 0 && <span className="pu-level">{levelLabel(user.hierarchy_level)}</span>}
                          <span>{user.role_name || user.role}</span>
                        </div>
                        {user.reporting_violation && (
                          <span className="ui-chip ui-chip--bad pu-violation" title="Existing reporting line where the manager is not more senior. Preserved; reassign to resolve.">
                            <AlertTriangle size={11} /> Seniority
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`pu-status ${isActive ? 'is-active' : ''}`}
                          onClick={() => toggleStatus(user)}
                          title={isActive ? 'Click to deactivate' : 'Click to activate'}
                        >
                          <i />
                          {isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td>
                        {activeDept ? (
                          <div className="pu-dept">
                            <b>{activeDept.department_name}</b>
                            {activeDept.is_eligible_for_assignment === false || user.role === 'manager' ? (
                              <span className="ui-chip ui-chip--violet" title="Supervisory role — tickets assigned manually or via escalation">
                                Supervisor · manual
                              </span>
                            ) : (
                              <span className="ui-chip ui-chip--ok" title="Active queue participant — receives tickets in automatic Round Robin rotation">
                                Round robin
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="ui-chip ui-chip--muted" title="General platform account without department queue routing">
                            No department
                          </span>
                        )}
                      </td>
                      <td>
                        {user.reports_to_name ? (
                          <span className="pu-manager">
                            <Avatar name={user.reports_to_name} size="sm" />
                            {user.reports_to_name}
                          </span>
                        ) : (
                          <span className="ui-muted">—</span>
                        )}
                      </td>
                      <td>
                        {groups.length ? (
                          <div className="pu-access" title={accessTitle}>
                            {groups.slice(0, 2).map((item) => (
                              <span key={`${item.menu}-${item.submenu}`} className="pu-access-pill">
                                {item.submenu || item.menu}
                                <em>{item.actions.length}</em>
                              </span>
                            ))}
                            {groups.length > 2 && <span className="pu-access-more">+{groups.length - 2}</span>}
                          </div>
                        ) : (
                          <span className="ui-muted pu-small">No access assigned</span>
                        )}
                      </td>
                      <td>
                        <div className="pu-actions">
                          <button
                            type="button"
                            className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
                            title="Edit user"
                            aria-label={`Edit ${user.platform_user_name}`}
                            onClick={() => startEdit(user)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm pu-danger"
                            title="Remove all menu access"
                            aria-label={`Remove access for ${user.platform_user_name}`}
                            onClick={() => removeAccess(user)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && filteredUsers.length > 0 && (
          <Pagination
            currentPage={page}
            totalPages={pageCount}
            totalItems={filteredUsers.length}
            limit={pageSize}
            onPageChange={(number) => setPage(number)}
          />
        )}
      </section>

      {/* Create / edit drawer */}
      <Modal
        open={open}
        drawer
        onClose={() => close()}
        title={editing ? 'Edit user and access' : 'Add platform user'}
        subtitle="Account details, reporting structure, department ticket routing and module permissions."
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => close()}>
              Cancel
            </button>
            <button type="submit" form="pu-form" className="ui-btn ui-btn--primary" disabled={saving}>
              {saving && <Loader2 size={15} className="animate-spin" />}
              {saving ? 'Saving…' : editing ? 'Save user and access' : 'Create user and save access'}
            </button>
          </>
        )}
      >
        <form id="pu-form" onSubmit={save} className="pu-form">
          <section className="pu-section">
            <header>
              <span className="pu-step">1</span>
              <div>
                <h3>Account</h3>
                <p>Sign-in details for this person.</p>
              </div>
            </header>
            <div className="pu-grid">
              <label className="ui-field">
                <span>Full name</span>
                <input
                  className="ui-input"
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                />
              </label>
              <label className="ui-field">
                <span>Email address</span>
                <input
                  className="ui-input"
                  required
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                />
              </label>
              <label className="ui-field pu-span">
                <span>{editing ? 'New password (leave blank to keep current)' : 'Password'}</span>
                <div className="pu-password">
                  <input
                    className="ui-input"
                    required={!editing}
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(event) => setForm({ ...form, password: event.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
            </div>
          </section>

          <section className="pu-section">
            <header>
              <span className="pu-step">2</span>
              <div>
                <h3>Role &amp; reporting</h3>
                <p>Seniority decides who they can report to.</p>
              </div>
            </header>
            <div className="pu-grid">
              <label className="ui-field">
                <span>Platform role</span>
                <select className="ui-select" required value={form.role} onChange={(event) => changeRole(event.target.value)}>
                  {!form.role && <option value="">— Select a role —</option>}
                  {groupRolesByLevel(roleOptions.filter((role) => !role.isCurrentOnly)).map(([level, levelRoles]) => (
                    <optgroup key={level} label={levelLabel(level)}>
                      {levelRoles.map((role) => (
                        <option key={role.role_code} value={role.role_code}>
                          {levelLabel(role.hierarchy_level)} · {role.role_name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {roleOptions
                    .filter((role) => role.isCurrentOnly)
                    .map((role) => (
                      <option key={role.role_code} value={role.role_code}>
                        {role.role_name} (current — not assignable)
                      </option>
                    ))}
                </select>
                {roleOptions.length === 0 && (
                  <small className="ui-field-error">
                    No assignable roles. Place a role in Organization Hierarchy → Role Hierarchy first.
                  </small>
                )}
              </label>

              <label className="ui-field">
                <span>Reports to (direct manager)</span>
                {isSuperAdminRole ? (
                  <span className="pu-root-note">
                    Super Admin is the root of the hierarchy and does not report to anyone.
                  </span>
                ) : (
                  <select
                    className="ui-select"
                    value={form.reports_to_id || form.reports_to_platform_user_id}
                    onChange={(event) => {
                      setManagerNotice('');
                      setForm({
                        ...form,
                        reports_to_id: event.target.value,
                        reports_to_platform_user_id: event.target.value,
                      });
                    }}
                  >
                    <option value="">— Super Admin (Platform Root Executive) —</option>
                    {managerCandidates.map((user) => (
                      <option key={user.platform_user_id} value={user.platform_user_id}>
                        {user.platform_user_name} ({Number(user.hierarchy_level) > 0 ? `${levelLabel(user.hierarchy_level)} · ` : ''}{user.role_name || user.role})
                        {user.isLegacy ? ' — current, not senior' : ''}
                      </option>
                    ))}
                  </select>
                )}
                {!isSuperAdminRole && selectedRole && (
                  <small>Only active users more senior than {levelLabel(selectedLevel)} are listed.</small>
                )}
              </label>

              {managerNotice && (
                <div role="status" className="pu-notice pu-notice--warn pu-span">{managerNotice}</div>
              )}
              {directReportConflicts.length > 0 && (
                <div role="alert" className="pu-notice pu-notice--bad pu-span">
                  {directReportConflicts.length} direct report(s) would no longer be junior to {selectedRole?.role_name} ({levelLabel(selectedLevel)}):{' '}
                  {directReportConflicts.map((u) => u.platform_user_name).join(', ')}. Reassign them before changing this role.
                </div>
              )}
            </div>
          </section>

          <section className="pu-section">
            <header>
              <span className="pu-step">3</span>
              <div>
                <h3>Department ticket routing</h3>
                <p>Optional: put this person in a department queue.</p>
              </div>
            </header>
            <label className="ui-field">
              <span>Assign to department</span>
              <select className="ui-select" value={form.department_id} onChange={(event) => setForm({ ...form, department_id: event.target.value })}>
                <option value="">None (General Platform Access)</option>
                {departments.length === 0 && (
                  <option disabled>
                    {isSuperAdmin
                      ? 'No active departments available'
                      : 'Department list unavailable with your current access'}
                  </option>
                )}
                {departments.map((dept) => (
                  <option key={dept.department_id} value={dept.department_id}>
                    {dept.department_name} ({dept.department_code})
                  </option>
                ))}
              </select>
            </label>
            {form.department_id && (
              <label className="pu-check-card">
                <input
                  type="checkbox"
                  checked={form.is_eligible_for_assignment}
                  onChange={(event) => setForm({ ...form, is_eligible_for_assignment: event.target.checked })}
                />
                <span>
                  <b>Include in automatic Round Robin ticket routing</b>
                  <small>Uncheck for Managers, Supervisors, or staff who only handle manual escalations.</small>
                </span>
              </label>
            )}
          </section>

          <section className="pu-section">
            <header>
              <span className="pu-step">4</span>
              <div>
                <h3>Menu &amp; submenu permissions</h3>
                <p>
                  {form.role === 'super_admin'
                    ? 'Super Admin users have full platform access and do not use individual menu grants.'
                    : `${selectedMenuCount} area${selectedMenuCount === 1 ? '' : 's'} selected`}
                </p>
              </div>
            </header>
            {form.role !== 'super_admin' && (
              <div className="pu-perms">
                {hierarchy.map((menu) => {
                  const standalone = !menu.subItems?.length;
                  const standaloneKey = `${menu.key}.`;
                  const standaloneSelected = Object.hasOwn(form.selections, standaloneKey);
                  const isOn = standalone ? standaloneSelected : !!expandedMenus[menu.key];
                  return (
                    <div key={menu.key} className={`pu-perm ${isOn ? 'is-on' : ''}`}>
                      <label className="pu-perm-head">
                        <input
                          type="checkbox"
                          checked={isOn}
                          onChange={() => (standalone ? toggleStandaloneMenu(menu) : toggleMenu(menu))}
                        />
                        <b>{menu.label}</b>
                        {!standalone && <small>{menu.subItems.length} submenus</small>}
                      </label>
                      {standalone && standaloneSelected && (
                        <div className="pu-pills">
                          {(menu.actions || ACTIONS).map((action) => (
                            <label key={action} className={`pu-pill ${(form.selections[standaloneKey] || []).includes(action) ? 'is-on' : ''}`}>
                              <input
                                type="checkbox"
                                checked={(form.selections[standaloneKey] || []).includes(action)}
                                onChange={() => toggleStandaloneAction(menu, action)}
                              />
                              {action}
                            </label>
                          ))}
                        </div>
                      )}
                      {!standalone && expandedMenus[menu.key] && (
                        <div className="pu-subs">
                          {menu.subItems.map((subItem) => {
                            const key = `${menu.key}.${subItem.key}`;
                            const selected = Object.hasOwn(form.selections, key);
                            return (
                              <div key={subItem.key} className="pu-sub">
                                <label className="pu-sub-head">
                                  <input type="checkbox" checked={selected} onChange={() => toggleSubmenu(menu, subItem)} />
                                  {subItem.label}
                                </label>
                                {selected && (
                                  <div className="pu-pills">
                                    {ACTIONS.map((action) => (
                                      <label key={action} className={`pu-pill ${(form.selections[key] || []).includes(action) ? 'is-on' : ''}`}>
                                        <input
                                          type="checkbox"
                                          checked={(form.selections[key] || []).includes(action)}
                                          onChange={() => toggleAction(menu, subItem, action)}
                                        />
                                        {action}
                                      </label>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmLevelChange)}
        title="Are you sure?"
        confirmLabel="Change Level & Save"
        loading={saving}
        onCancel={() => !saving && setConfirmLevelChange(null)}
        onConfirm={performSave}
      >
        {confirmLevelChange && (
          <>
            <p style={{ margin: '0 0 8px' }}>
              Change <strong>{form.name || 'this user'}</strong> from <strong>{confirmLevelChange.fromRole}</strong>{' '}
              ({levelLabel(confirmLevelChange.fromLevel)}) to <strong>{confirmLevelChange.toRole}</strong>{' '}
              ({levelLabel(confirmLevelChange.toLevel)})?
            </p>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--pa-text-3, #64748b)' }}>
              Their position in the reporting hierarchy changes. The server validates the reporting manager and
              direct reports before anything is saved.
            </p>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
