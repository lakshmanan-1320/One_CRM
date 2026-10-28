import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X, Eye, EyeOff, GitFork } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import useAuthStore from '../../../store/useAuthStore';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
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

  const pageCount = Math.max(1, Math.ceil(visibleUsers.length / pageSize));
  const pageUsers = visibleUsers.slice((page - 1) * pageSize, page * pageSize);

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

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#0f172a' }}>Platform Users</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5, color: '#64748b' }}>
            Manage Super Admin platform users, portal roles, reporting hierarchy, and menu action access.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link
            to="/platform/hierarchy/tree"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              textDecoration: 'none',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <GitFork size={16} color="#f26b38" />
            <span>Organization Hierarchy</span>
          </Link>
          <button
            className="primary"
            onClick={startNew}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={17} /> Add User
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', border: '1px solid #e2e8f0', borderRadius: 12 }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1180 }}>
            <thead>
              <tr style={{ textAlign: 'left', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: 12, textTransform: 'uppercase', color: '#64748b', letterSpacing: '0.05em' }}>
                <th style={{ padding: 14 }}>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Department Assignment</th>
                <th>Reports To</th>
                <th>Menu and Submenu Access</th>
                <th style={{ padding: 14, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="muted" style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>
                    Loading platform users...
                  </td>
                </tr>
              ) : visibleUsers.length ? (
                pageUsers.map((user) => {
                  const grants = grantsByUser[user.platform_user_id] || user.menu_access || [];
                  const group = grants.reduce((items, grant) => {
                    const key = `${grant.menu_key}.${grant.submenu_key || ''}`;
                    (items[key] ||= {
                      menu: grant.menu_label || hierarchy.find((item) => item.key === grant.menu_key)?.label || grant.menu_key,
                      submenu: grant.submenu_label || labelFor(grant.menu_key, grant.submenu_key),
                      actions: [],
                    }).actions.push(grant.action_code);
                    return items;
                  }, {});

                  const userDepts = Array.isArray(user.departments) ? user.departments : [];
                  const activeDept = userDepts.find((d) => d.is_active !== false);

                  return (
                    <tr key={user.platform_user_id} style={{ borderTop: '1px solid #f1f5f9', fontSize: 13.5 }}>
                      <td style={{ padding: 14, fontWeight: 600, color: '#0f172a' }}>{user.platform_user_name}</td>
                      <td style={{ color: '#475569' }}>{user.platform_user_email}</td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: user.role === 'super_admin' ? '#fdf2f8' : '#f1f5f9',
                            color: user.role === 'super_admin' ? '#be185d' : '#334155',
                            border: user.role === 'super_admin' ? '1px solid #fbcfe8' : '1px solid #e2e8f0',
                          }}
                        >
                          {Number(user.hierarchy_level) > 0 ? `${levelLabel(user.hierarchy_level)} · ` : ''}
                          {user.role_name || user.role}
                        </span>
                        {user.reporting_violation && (
                          <span
                            title="Existing reporting line where the manager is not more senior. Preserved; reassign to resolve."
                            style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#b91c1c' }}
                          >
                            ⚠ Seniority
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => toggleStatus(user)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            color: user.platform_user_status === 'active' ? '#15803d' : '#6b7280',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              background: user.platform_user_status === 'active' ? '#16a34a' : '#9ca3af',
                            }}
                          />
                          {user.platform_user_status === 'active' ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td>
                        {activeDept ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{activeDept.department_name}</span>
                            {activeDept.is_eligible_for_assignment === false || user.role === 'manager' ? (
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  background: '#f3e8ff',
                                  color: '#7e22ce',
                                  border: '1px solid #e9d5ff',
                                  fontWeight: 700,
                                }}
                                title="Supervisory role — tickets assigned manually or via escalation"
                              >
                                Supervisor (Manual Only)
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  background: '#ecfdf5',
                                  color: '#047857',
                                  border: '1px solid #a7f3d0',
                                  fontWeight: 700,
                                }}
                                title="Active queue participant — receives tickets in automatic Round Robin rotation"
                              >
                                Round Robin Active
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            style={{
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 4,
                              background: '#f1f5f9',
                              color: '#64748b',
                              border: '1px solid #e2e8f0',
                              fontWeight: 600,
                            }}
                            title="General platform account without department queue routing"
                          >
                            No Department
                          </span>
                        )}
                      </td>
                      <td>
                        {user.reports_to_name ? (
                          <span style={{ color: '#0f172a', fontWeight: 500 }}>{user.reports_to_name}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td style={{ padding: 10, maxWidth: 300 }}>
                        {Object.values(group).length ? (
                          Object.values(group).map((item, index) => (
                            <div key={index} style={{ marginBottom: 4, fontSize: 12 }}>
                              <strong>
                                {item.menu}
                                {item.submenu ? ` / ${item.submenu}` : ''}
                              </strong>
                              : {item.actions.map((action) => action[0].toUpperCase() + action.slice(1)).join(', ')}
                            </div>
                          ))
                        ) : (
                          <span className="muted" style={{ fontSize: 12 }}>No access assigned</span>
                        )}
                      </td>
                      <td style={{ padding: 14, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button
                          type="button"
                          title="Edit user"
                          aria-label={`Edit ${user.platform_user_name}`}
                          onClick={() => startEdit(user)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#334155' }}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          title="Remove all menu access"
                          aria-label={`Remove access for ${user.platform_user_name}`}
                          onClick={() => removeAccess(user)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#dc2626', marginLeft: 10 }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="muted" style={{ padding: 28, textAlign: 'center' }}>
                    No platform users yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {!loading && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: 6,
              padding: '12px 16px',
              borderTop: '1px solid #e2e8f0',
              background: '#f8fafc',
            }}
          >
            <span className="muted" style={{ marginRight: 8, fontSize: 13 }}>
              Page {page} of {pageCount} ({visibleUsers.length} total)
            </span>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              style={{
                padding: '5px 12px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: page <= 1 ? 'not-allowed' : 'pointer',
                opacity: page <= 1 ? 0.5 : 1,
                fontSize: 13,
              }}
            >
              Previous
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
              <button
                key={number}
                type="button"
                aria-current={page === number ? 'page' : undefined}
                onClick={() => setPage(number)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  border: page === number ? '1px solid #f26b38' : '1px solid #cbd5e1',
                  background: page === number ? '#fff7ed' : '#ffffff',
                  fontWeight: page === number ? 700 : 500,
                  color: page === number ? '#f26b38' : '#334155',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                {number}
              </button>
            ))}
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              style={{
                padding: '5px 12px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: page >= pageCount ? 'not-allowed' : 'pointer',
                opacity: page >= pageCount ? 0.5 : 1,
                fontSize: 13,
              }}
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Modal Dialog */}
      {open && (
        <div
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && close()}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            background: 'rgba(13, 18, 28, 0.55)',
            backdropFilter: 'blur(2px)',
          }}
        >
          <form
            onSubmit={save}
            className="card"
            style={{
              width: 'min(100%, 900px)',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: 28,
              background: '#ffffff',
              borderRadius: 14,
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.15)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                  {editing ? 'Edit User and Access' : 'Add Platform User'}
                </h2>
                <p className="muted" style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                  Set account details, reporting structure, department ticket routing, and module permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => close()}
                aria-label="Close"
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Account Details */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginTop: 20 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Full Name
                <input
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Email Address
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                {editing ? 'New Password (leave blank to keep current)' : 'Password'}
                <div style={{ position: 'relative' }}>
                  <input
                    required={!editing}
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={(event) => setForm({ ...form, password: event.target.value })}
                    style={{ width: '100%', padding: '8px 36px 8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, boxSizing: 'border-box' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', color: '#94a3b8' }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Platform Role
                <select
                  required
                  value={form.role}
                  onChange={(event) => changeRole(event.target.value)}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, background: '#ffffff' }}
                >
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
                  <span style={{ fontSize: 11.5, fontWeight: 400, color: '#b91c1c' }}>
                    No assignable roles. Place a role in Organization Hierarchy → Role Hierarchy first.
                  </span>
                )}
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Reports To (Direct Manager)
                {isSuperAdminRole ? (
                  <span style={{ padding: '8px 12px', borderRadius: 8, border: '1px dashed #cbd5e1', fontSize: 13, fontWeight: 400, color: '#64748b' }}>
                    Super Admin is the root of the hierarchy and does not report to anyone.
                  </span>
                ) : (
                  <select
                    value={form.reports_to_id || form.reports_to_platform_user_id}
                    onChange={(event) => {
                      setManagerNotice('');
                      setForm({
                        ...form,
                        reports_to_id: event.target.value,
                        reports_to_platform_user_id: event.target.value,
                      });
                    }}
                    style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, background: '#ffffff' }}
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
                  <span style={{ fontSize: 11.5, fontWeight: 400, color: '#64748b' }}>
                    Only active users more senior than {levelLabel(selectedLevel)} are listed.
                  </span>
                )}
                {managerNotice && (
                  <span role="status" style={{ fontSize: 12, fontWeight: 500, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 8px' }}>
                    {managerNotice}
                  </span>
                )}
              </label>
              {directReportConflicts.length > 0 && (
                <div role="alert" style={{ gridColumn: '1 / -1', fontSize: 12.5, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '8px 12px' }}>
                  {directReportConflicts.length} direct report(s) would no longer be junior to {selectedRole?.role_name} ({levelLabel(selectedLevel)}):{' '}
                  {directReportConflicts.map((u) => u.platform_user_name).join(', ')}. Reassign them before changing this role.
                </div>
              )}
            </div>

            {/* Department Ticket Assignment */}
            <fieldset style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 22, background: '#f8fafc' }}>
              <legend style={{ padding: '0 8px', fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                Department Ticket Routing
              </legend>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Assign to Department
                <select
                  value={form.department_id}
                  onChange={(event) => setForm({ ...form, department_id: event.target.value })}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, background: '#ffffff' }}
                >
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
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, marginTop: 14 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginTop: 24, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.is_eligible_for_assignment}
                      onChange={(event) =>
                        setForm({ ...form, is_eligible_for_assignment: event.target.checked })
                      }
                      style={{ width: 16, height: 16 }}
                    />
                    <div>
                      <div>Include in automatic Round Robin ticket routing</div>
                      <div style={{ fontSize: 11.5, fontWeight: 400, color: '#64748b', marginTop: 2 }}>
                        Uncheck for Managers, Supervisors, or staff who only handle manual escalations.
                      </div>
                    </div>
                  </label>
                </div>
              )}
            </fieldset>

            {/* Menu and Submenu Permissions */}
            {form.role === 'super_admin' ? (
              <p className="muted" style={{ marginTop: 20, fontSize: 13, color: '#64748b' }}>
                Super Admin users have full platform access and do not use individual menu grants.
              </p>
            ) : (
              <fieldset style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 16, marginTop: 22, background: '#ffffff' }}>
                <legend style={{ padding: '0 8px', fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                  Menu and Submenu Permissions
                </legend>
                {hierarchy.map((menu) => {
                  const standalone = !menu.subItems?.length;
                  const standaloneKey = `${menu.key}.`;
                  const standaloneSelected = Object.hasOwn(form.selections, standaloneKey);
                  return (
                    <div key={menu.key} style={{ padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={standalone ? standaloneSelected : !!expandedMenus[menu.key]}
                          onChange={() => (standalone ? toggleStandaloneMenu(menu) : toggleMenu(menu))}
                          style={{ width: 16, height: 16 }}
                        />
                        {menu.label}
                      </label>
                      {standalone && standaloneSelected && (
                        <div style={{ margin: '10px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
                          {(menu.actions || ACTIONS).map((action) => (
                            <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize', fontSize: 13, cursor: 'pointer' }}>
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
                        <div style={{ margin: '10px 0 0 24px', display: 'grid', gap: 12 }}>
                          {menu.subItems.map((subItem) => {
                            const key = `${menu.key}.${subItem.key}`;
                            const selected = Object.hasOwn(form.selections, key);
                            return (
                              <div key={subItem.key} style={{ padding: '8px 0 0 12px', borderLeft: '2px solid #e2e8f0' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    onChange={() => toggleSubmenu(menu, subItem)}
                                  />
                                  {subItem.label}
                                </label>
                                {selected && (
                                  <div style={{ margin: '8px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
                                    {ACTIONS.map((action) => (
                                      <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize', fontSize: 12.5, cursor: 'pointer' }}>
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
              </fieldset>
            )}

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
              <button
                type="button"
                onClick={() => close()}
                style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', fontSize: 13.5, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={saving}
                style={{ padding: '8px 20px', borderRadius: 8, cursor: saving ? 'not-allowed' : 'pointer', fontSize: 13.5, fontWeight: 600 }}
              >
                {saving ? 'Saving...' : editing ? 'Save User and Access' : 'Create User and Save Access'}
              </button>
            </div>
          </form>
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
                <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
                  Their position in the reporting hierarchy changes. The server validates the reporting manager and
                  direct reports before anything is saved.
                </p>
              </>
            )}
          </ConfirmDialog>
        </div>
      )}
    </div>
  );
}
