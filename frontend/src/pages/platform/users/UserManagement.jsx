import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const ACTIONS = ['view', 'create', 'edit', 'delete'];
const emptyForm = { name: '', email: '', password: '', role: 'employee', userId: '', selections: {} };

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [hierarchy, setHierarchy] = useState([]);
  const [access, setAccess] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [expandedMenus, setExpandedMenus] = useState({});
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const load = async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      axiosClient.get('/platform/users'),
      axiosClient.get('/platform/roles'),
      axiosClient.get('/platform/access/catalog'),
      axiosClient.get('/platform/access'),
    ]);
    const [usersResult, rolesResult, catalogResult, accessResult] = results;
    if (usersResult.status === 'fulfilled') setUsers(usersResult.value.data?.data || []);
    else toast.error(usersResult.reason.response?.data?.error?.message || 'Unable to load platform users.');
    if (rolesResult.status === 'fulfilled') setRoles(rolesResult.value.data?.data || []);
    else toast.error(rolesResult.reason.response?.data?.error?.message || 'Unable to load platform roles.');
    if (catalogResult.status === 'fulfilled') setHierarchy(catalogResult.value.data?.data || []);
    else toast.error(catalogResult.reason.response?.data?.error?.message || 'Unable to load the access menu.');
    if (accessResult.status === 'fulfilled') setAccess(accessResult.value.data?.data || []);
    else toast.error(accessResult.reason.response?.data?.error?.message || 'Unable to load saved access settings.');
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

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
  };

  const startNew = () => {
    setEditing(false);
    setForm(emptyForm);
    setExpandedMenus({});
    setOpen(true);
  };

  const startEdit = (user) => {
    const selections = {};
    const expanded = {};
    const userGrants = grantsByUser[user.platform_user_id] || [];
    userGrants.forEach((grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key || ''}`;
      (selections[key] ||= []).push(grant.action_code);
      expanded[grant.menu_key] = true;
    });
    setEditing(true);
    setForm({
      name: user.platform_user_name,
      email: user.platform_user_email,
      password: '',
      role: user.role,
      userId: user.platform_user_id,
      selections,
    });
    setExpandedMenus(expanded);
    setOpen(true);
  };

  const toggleMenu = (menu) => {
    const isExpanded = !!expandedMenus[menu.key];
    if (isExpanded) {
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
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selections = { ...current.selections };
      if (Object.hasOwn(selections, key)) delete selections[key];
      else selections[key] = [];
      return { ...current, selections };
    });
  };

  const toggleAction = (menu, subItem, action) => {
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selected = current.selections[key] || [];
      const actions = selected.includes(action)
        ? selected.filter((item) => item !== action)
        : [...selected, action];
      return { ...current, selections: { ...current.selections, [key]: actions } };
    });
  };

  const toggleMenuAction = (menu, action) => {
    const key = `${menu.key}.`;
    setForm((current) => {
      const selected = current.selections[key] || [];
      const actions = selected.includes(action)
        ? selected.filter((item) => item !== action)
        : [...selected, action];
      const selections = { ...current.selections };
      if (actions.length) selections[key] = actions;
      else delete selections[key];
      return { ...current, selections };
    });
  };

  const save = async (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2 || !form.email.trim() || !form.role) return toast.error('Enter name, email and role.');
    if (!editing && form.password.length < 8) return toast.error('Password must be at least 8 characters.');
    if (form.role !== 'super_admin') {
      const selected = Object.entries(form.selections);
      if (!selected.length) return toast.error('Choose at least one menu, submenu, and action.');
      if (selected.some(([, actions]) => !actions.length)) return toast.error('Choose at least one action for every selected submenu.');
    }

    const grants = Object.entries(form.selections).flatMap(([key, actions]) => {
      const [menuKey, submenuKey] = key.split('.');
      return actions.map((action) => ({ menuKey, submenuKey: submenuKey || null, action }));
    });
    const payload = { name: form.name.trim(), email: form.email.trim().toLowerCase(), role: form.role };
    if (form.password) payload.password = form.password;
    setSaving(true);
    let savedUserId = form.userId;
    try {
      if (editing) {
        await axiosClient.put(`/platform/users/${form.userId}`, payload);
      } else {
        const response = await axiosClient.post('/platform/users', payload);
        const createdUser = response.data?.data || response.data;
        savedUserId = createdUser.platform_user_id;
      }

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

      toast.success(editing ? 'User and access updated successfully.' : 'User created with access successfully.');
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

  const labelFor = (menuKey, submenuKey) => hierarchy
    .find((menu) => menu.key === menuKey)?.subItems
    .find((subItem) => subItem.key === submenuKey)?.label || submenuKey;

  return <div style={{ maxWidth: 1440, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 16 }}>
      <div><h1 style={{ margin: 0 }}>User Management</h1><p className="muted">Create platform users and manage their menu, submenu, and action access in one place.</p></div>
      <button className="primary" onClick={startNew}><Plus size={17} /> Add User</button>
    </div>

    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 940 }}>
        <thead><tr style={{ textAlign: 'left', background: 'var(--pa-fill-1, #f8fafc)' }}>
          <th style={{ padding: 14 }}>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Menu and Submenu Access</th><th>Granted Actions</th><th style={{ padding: 14 }}>Manage</th>
        </tr></thead>
        <tbody>{loading ? <tr><td colSpan="7" className="muted" style={{ padding: 28, textAlign: 'center' }}>Loading users...</td></tr> :
          users.length ? users.map((user) => {
            const grants = grantsByUser[user.platform_user_id] || [];
            const group = grants.reduce((items, grant) => {
              const key = `${grant.menu_key}.${grant.submenu_key}`;
              (items[key] ||= { menu: hierarchy.find((item) => item.key === grant.menu_key)?.label || grant.menu_key, submenu: labelFor(grant.menu_key, grant.submenu_key), actions: [] }).actions.push(grant.action_code);
              return items;
            }, {});
            return <tr key={user.platform_user_id} style={{ borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: 14, fontWeight: 600 }}>{user.platform_user_name}</td>
              <td>{user.platform_user_email}</td>
              <td>{user.role_name || user.role}</td>
              <td><button type="button" onClick={() => toggleStatus(user)} style={{ color: user.platform_user_status === 'active' ? 'var(--pa-ok, #15803d)' : 'var(--pa-text-3, #6b7280)', fontWeight: 700 }}>{user.platform_user_status === 'active' ? 'Active' : 'Inactive'}</button></td>
              <td style={{ padding: 10 }}>{Object.values(group).length ? Object.values(group).map((item, index) => <div key={index} style={{ marginBottom: 4 }}><strong>{item.menu} / {item.submenu}</strong>: {item.actions.map((action) => action[0].toUpperCase() + action.slice(1)).join(', ')}</div>) : <span className="muted">No access assigned</span>}</td>
              <td style={{ padding: 10 }}>{[...new Set(grants.map((grant) => grant.action_code))].map((action) => <span key={action} style={{ display: 'inline-block', margin: 2, padding: '2px 7px', borderRadius: 10, background: 'var(--pa-fill-2, #f1f5f9)', fontSize: 12, textTransform: 'capitalize' }}>{action}</span>)}</td>
              <td style={{ padding: 14, whiteSpace: 'nowrap' }}><button type="button" title="Edit user and access" aria-label={`Edit ${user.platform_user_name}`} onClick={() => startEdit(user)}><Pencil size={17} /></button>{grants.length > 0 && <button type="button" title="Remove all menu access" aria-label={`Remove access for ${user.platform_user_name}`} onClick={() => removeAccess(user)} style={{ color: 'var(--pa-bad, #dc2626)', marginLeft: 10 }}><Trash2 size={17} /></button>}</td>
            </tr>;
          }) : <tr><td colSpan="7" className="muted" style={{ padding: 28, textAlign: 'center' }}>No platform users yet.</td></tr>}
        </tbody>
      </table></div>
    </div>

    {open && <div role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()} style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(13,18,28,.55)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(100%, 900px)', maxHeight: '92vh', overflowY: 'auto', padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><div><h2 style={{ margin: 0 }}>{editing ? 'Edit User and Access' : 'Add User'}</h2><p className="muted" style={{ marginBottom: 0 }}>Set account details and permissions together.</p></div><button type="button" onClick={close} aria-label="Close"><X size={20} /></button></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginTop: 20 }}>
          <label>Name<input required minLength="2" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>{editing ? 'New password (leave blank to keep current)' : 'Password'}<input required={!editing} minLength="8" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
          <label>Platform role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{roles.map((role) => <option key={role.role_code} value={role.role_code}>{role.role_name}</option>)}</select></label>
        </div>
        {form.role === 'super_admin' ? <p className="muted" style={{ marginTop: 20 }}>Super Admin users have full access and don’t use individual menu grants.</p> : <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 14, marginTop: 20 }}><legend>Menu and Submenu Permissions</legend>
          {hierarchy.map((menu) => <div key={menu.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700 }}><input type="checkbox" checked={!!expandedMenus[menu.key]} onChange={() => toggleMenu(menu)} />{menu.label}</label>
            {expandedMenus[menu.key] && <div style={{ margin: '10px 0 0 24px', display: 'grid', gap: 12 }}>
              {menu.actions?.length > 0 && <div style={{ padding: '8px 0 0 12px', borderLeft: '2px solid var(--line)' }}>
                <strong>{menu.label} access</strong>
                <div style={{ margin: '8px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
                  {menu.actions.map((action) => <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize' }}><input type="checkbox" checked={(form.selections[`${menu.key}.`] || []).includes(action)} onChange={() => toggleMenuAction(menu, action)} />{action}</label>)}
                </div>
              </div>}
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
          </div>)}
        </fieldset>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save User and Access' : 'Create User and Save Access'}</button></div>
      </form>
    </div>}
  </div>;
}
