import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import useAuthStore from '../../../store/useAuthStore';

const ACTIONS = ['view', 'create', 'edit', 'delete'];
const emptyForm = { name: '', email: '', password: '', role: 'employee', userId: '', reports_to_platform_user_id: '', department_id: '', max_workload: 5, is_eligible_for_assignment: true, selections: {} };

export default function CreateUser() {
  const panel = useAuthStore((state) => state.panel);
  const authUser = useAuthStore((state) => state.user);
  const navigation = useAuthStore((state) => state.navigation);
  const isSuperAdmin = panel === 'super_admin' || authUser?.role === 'super_admin';
  const canViewDepartments = navigation.some((menu) =>
    menu.key === 'departments' && (menu.subItems || []).some((item) => item.key === 'all_departments')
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
  const [permissionConfigTouched, setPermissionConfigTouched] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const visibleUsers = useMemo(() => users.filter((user) => {
    const roleCodes = [user.role, user.role_code, user.role_name]
      .map((role) => String(role || '').toLowerCase().replace(/[^a-z]/g, ''));
    return !roleCodes.includes('superadmin');
  }), [users]);
  const pageCount = Math.max(1, Math.ceil(visibleUsers.length / pageSize));
  const pageUsers = visibleUsers.slice((page - 1) * pageSize, page * pageSize);

  const load = async () => {
    setLoading(true);
    const requests = [
      axiosClient.get('/platform/users'),
      axiosClient.get('/platform/roles'),
    ];
    requests.push(axiosClient.get('/platform/access/catalog'));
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

  useEffect(() => { load(); }, [isSuperAdmin, canViewDepartments]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  const grantsByUser = useMemo(() => access.reduce((groups, grant) => {
    (groups[grant.platform_user_id] ||= []).push(grant);
    return groups;
  }, {}), [access]);

  const close = (force = false) => {
    if (saving && !force) return;
    setOpen(false);
    setEditing(false);
    setForm(emptyForm);
    setExpandedMenus({});
    setPermissionConfigTouched(false);
  };

  const startNew = () => {
    setEditing(false);
    setForm({
      ...emptyForm,
      reports_to_platform_user_id: isSuperAdmin ? '' : authUser?.platform_user_id || '',
    });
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
    const department = user.departments?.find((item) => item.is_active && item.department_is_active);
    setEditing(true);
    setForm({
      name: user.platform_user_name,
      email: user.platform_user_email,
      password: '',
      role: user.role,
      userId: user.platform_user_id,
      reports_to_platform_user_id: user.reports_to_platform_user_id || '',
      department_id: department?.department_id || '',
      max_workload: department?.max_workload || 5,
      is_eligible_for_assignment: department?.is_eligible !== false,
      selections,
    });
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
    if (form.name.trim().length < 2 || !form.email.trim() || !form.role) return toast.error('Enter name, email and role.');
    if (!editing && form.password.length < 8) return toast.error('Password must be at least 8 characters.');
    const workload = Number(form.max_workload);
    if (form.department_id && (!Number.isInteger(workload) || workload < 1 || workload > 100)) return toast.error('Workload capacity must be between 1 and 100.');
    const grants = Object.entries(form.selections).flatMap(([key, actions]) => {
      const [menuKey, submenuKey] = key.split('.');
      return actions.map((action) => ({ menuKey, submenuKey, action }));
    });
    const payload = {
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      role: form.role,
      reports_to_platform_user_id: form.reports_to_platform_user_id || null,
      department_id: form.department_id || null,
      max_workload: form.department_id ? workload : 5,
      is_eligible_for_assignment: form.is_eligible_for_assignment,
    };
    if (form.password) payload.password = form.password;
    setSaving(true);
    let savedUserId = form.userId;
    try {
      if (!isSuperAdmin && permissionConfigTouched) {
        await axiosClient.put('/platform/access', {
          userId: form.userId || '00000000-0000-0000-0000-000000000000',
          grants,
        });
      }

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
          toast.error(editing
            ? `User details were saved, but access was not updated: ${message}`
            : `User was created, but access was not saved: ${message}`);
          close(true);
          await load();
          return;
        }
      }

      toast.success(!isSuperAdmin
        ? (editing ? 'User updated successfully.' : 'User created. Ask a Super Admin to assign menu access.')
        : form.role === 'super_admin'
        ? (editing ? 'Super Admin updated successfully.' : 'Super Admin created successfully.')
        : grants.length
          ? (editing ? 'User and access updated successfully.' : 'User created with access successfully.')
          : (editing ? 'User saved with no menu access.' : 'User created with no menu access.'));
      close(true);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save user.');
    } finally {
      setSaving(false);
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
    return hierarchy.find((menu) => menu.key === menuKey)?.subItems
      .find((subItem) => subItem.key === submenuKey)?.label || submenuKey;
  };

  return <div style={{ maxWidth: 1440, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 16 }}>
      <div><h1 style={{ margin: 0 }}>User Management</h1><p className="muted">Create platform users and manage their menu, submenu, and action access in one place.</p></div>
      <button className="primary" onClick={startNew}><Plus size={17} /> Add User</button>
    </div>

    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1180 }}>
        <thead><tr style={{ textAlign: 'left', background: '#f8fafc' }}>
          <th style={{ padding: 14 }}>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Menu and Submenu Access</th><th>Reports To</th><th style={{ padding: 14 }}>Actions</th>
        </tr></thead>
        <tbody>{loading ? <tr><td colSpan={7} className="muted" style={{ padding: 28, textAlign: 'center' }}>Loading users...</td></tr> :
          visibleUsers.length ? pageUsers.map((user) => {
            const grants = grantsByUser[user.platform_user_id] || user.menu_access || [];
            const group = grants.reduce((items, grant) => {
              const key = `${grant.menu_key}.${grant.submenu_key}`;
              (items[key] ||= { menu: grant.menu_label || hierarchy.find((item) => item.key === grant.menu_key)?.label || grant.menu_key, submenu: grant.submenu_label || labelFor(grant.menu_key, grant.submenu_key), actions: [] }).actions.push(grant.action_code);
              return items;
            }, {});
            return <tr key={user.platform_user_id} style={{ borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: 14, fontWeight: 600 }}>{user.platform_user_name}</td>
              <td>{user.platform_user_email}</td>
              <td>{user.role_name || user.role}</td>
              <td><button type="button" onClick={() => toggleStatus(user)} style={{ color: user.platform_user_status === 'active' ? '#15803d' : '#6b7280', fontWeight: 700 }}>{user.platform_user_status === 'active' ? 'Active' : 'Inactive'}</button></td>
              <td style={{ padding: 10 }}>{Object.values(group).length ? Object.values(group).map((item, index) => <div key={index} style={{ marginBottom: 4 }}><strong>{item.menu}{item.submenu ? ` / ${item.submenu}` : ''}</strong>: {item.actions.map((action) => action[0].toUpperCase() + action.slice(1)).join(', ')}</div>) : <span className="muted">No access assigned</span>}</td>
              <td>{user.reports_to_name || <span className="muted">—</span>}</td>
              <td style={{ padding: 14, whiteSpace: 'nowrap' }}><button type="button" title="Edit user" aria-label={`Edit ${user.platform_user_name}`} onClick={() => startEdit(user)}><Pencil size={17} /></button><button type="button" title="Remove all menu access" aria-label={`Remove access for ${user.platform_user_name}`} onClick={() => removeAccess(user)} style={{ color: '#dc2626', marginLeft: 10 }}><Trash2 size={17} /></button></td>
            </tr>;
          }) : <tr><td colSpan={7} className="muted" style={{ padding: 28, textAlign: 'center' }}>No platform users yet.</td></tr>}
        </tbody>
      </table></div>
      {!loading && <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
        <span className="muted" style={{ marginRight: 8 }}>Page {page} of {pageCount}</span>
        <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} style={page === number ? { fontWeight: 700, color: '#2563eb' } : undefined}>{number}</button>)}
        <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button>
      </div>}
    </div>

    {open && <div role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()} style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(13,18,28,.55)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(100%, 900px)', maxHeight: '92vh', overflowY: 'auto', padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><div><h2 style={{ margin: 0 }}>{editing ? 'Edit User and Access' : 'Add User'}</h2><p className="muted" style={{ marginBottom: 0 }}>Set account details and permissions together.</p></div><button type="button" onClick={close} aria-label="Close"><X size={20} /></button></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginTop: 20 }}>
          <label>Name<input required minLength="2" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>{editing ? 'New password (leave blank to keep current)' : 'Password'}<input required={!editing} minLength="8" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
          <label>Platform role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{roles.map((role) => <option key={role.role_code} value={role.role_code}>{role.role_name}</option>)}</select></label>
          <label>Reports To<select value={form.reports_to_platform_user_id} onChange={(event) => setForm({ ...form, reports_to_platform_user_id: event.target.value })}><option value="">No reporting manager</option>{users.filter((user) => user.platform_user_id !== form.userId).map((user) => <option key={user.platform_user_id} value={user.platform_user_id}>{user.platform_user_name} ({user.role_name || user.role})</option>)}</select></label>
        </div>
        <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 14, marginTop: 20 }}><legend>Department Ticket Assignment</legend>
          <label>Assign to Department<select value={form.department_id} onChange={(event) => setForm({ ...form, department_id: event.target.value })}><option value="">Unassigned (no ticket routing)</option>{departments.length === 0 && <option disabled>{isSuperAdmin ? 'No active departments available' : 'Department list unavailable with your current access'}</option>}{departments.map((department) => <option key={department.department_id} value={department.department_id}>{department.department_name} ({department.department_code})</option>)}</select></label>
          {form.department_id && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 12 }}>
            <label>Maximum open tickets<input type="number" min="1" max="100" value={form.max_workload} onChange={(event) => setForm({ ...form, max_workload: event.target.value })} /></label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={form.is_eligible_for_assignment} onChange={(event) => setForm({ ...form, is_eligible_for_assignment: event.target.checked })} />Eligible for automatic ticket assignment</label>
          </div>}
        </fieldset>
        {form.role === 'super_admin' ? <p className="muted" style={{ marginTop: 20 }}>Super Admin users have full access and don’t use individual menu grants.</p> : <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 14, marginTop: 20 }}><legend>Menu and Submenu Permissions</legend>
          {hierarchy.map((menu) => {
            const standalone = !menu.subItems?.length;
            const standaloneKey = `${menu.key}.`;
            const standaloneSelected = Object.hasOwn(form.selections, standaloneKey);
            return <div key={menu.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700 }}><input type="checkbox" checked={standalone ? standaloneSelected : !!expandedMenus[menu.key]} onChange={() => standalone ? toggleStandaloneMenu(menu) : toggleMenu(menu)} />{menu.label}</label>
            {standalone && standaloneSelected && <div style={{ margin: '10px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
              {(menu.actions || ACTIONS).map((action) => <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize' }}><input type="checkbox" checked={(form.selections[standaloneKey] || []).includes(action)} onChange={() => toggleStandaloneAction(menu, action)} />{action}</label>)}
            </div>}
            {!standalone && expandedMenus[menu.key] && <div style={{ margin: '10px 0 0 24px', display: 'grid', gap: 12 }}>
              {menu.subItems.map((subItem) => {
                const key = `${menu.key}.${subItem.key}`;
                const selected = Object.hasOwn(form.selections, key);
                return <div key={subItem.key} style={{ padding: '8px 0 0 12px', borderLeft: '2px solid var(--line)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}><input type="checkbox" checked={selected} onChange={() => toggleSubmenu(menu, subItem)} />{subItem.label}</label>
                  {selected && <div style={{ margin: '8px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
                    {ACTIONS.map((action) => <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize' }}><input type="checkbox" checked={(form.selections[key] || []).includes(action)} onChange={() => toggleAction(menu, subItem, action)} />{action}</label>)}
                  </div>}
                </div>;
              })}
            </div>}
          </div>;
          })}
        </fieldset>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save User and Access' : 'Create User and Save Access'}</button></div>
      </form>
    </div>}
  </div>;
}
