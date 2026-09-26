import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const empty = { userId: '', selections: {} };
const ACTIONS = ['view', 'delete', 'create', 'edit'];

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [hierarchy, setHierarchy] = useState([]);
  const [access, setAccess] = useState([]);
  const [form, setForm] = useState(empty);
  const [expandedMenus, setExpandedMenus] = useState({});
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    const results = await Promise.allSettled([
      axiosClient.get('/platform/access/users'),
      axiosClient.get('/platform/access/catalog'),
      axiosClient.get('/platform/access'),
    ]);
    const [userResult, catalogResult, accessResult] = results;

    if (userResult.status === 'fulfilled') setUsers(userResult.value.data?.data || []);
    else toast.error(userResult.reason.response?.data?.error?.message || 'Unable to load platform users.');

    if (catalogResult.status === 'fulfilled') setHierarchy(catalogResult.value.data?.data || []);
    else toast.error(catalogResult.reason.response?.data?.error?.message || 'Unable to load the access menu.');

    if (accessResult.status === 'fulfilled') setAccess(accessResult.value.data?.data || []);
    else toast.error(accessResult.reason.response?.data?.error?.message || 'Unable to load saved access settings.');
  };
  useEffect(() => { load(); }, []);

  const user = users.find((item) => item.platform_user_id === form.userId);
  const accessByUser = useMemo(() => Object.values(access.reduce((groups, grant) => {
    (groups[grant.platform_user_id] ||= {
      platform_user_id: grant.platform_user_id,
      platform_user_name: grant.platform_user_name,
      grants: [],
    }).grants.push(grant);
    return groups;
  }, {})), [access]);

  const close = () => {
    if (saving) return;
    setOpen(false);
    setEditing(null);
    setForm(empty);
    setExpandedMenus({});
  };

  const startNew = () => {
    setEditing(null);
    setForm(empty);
    setExpandedMenus({});
    setOpen(true);
  };

  const edit = (row) => {
    const selections = {};
    const expanded = {};
    row.grants.forEach((grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key}`;
      (selections[key] ||= []).push(grant.action_code);
      expanded[grant.menu_key] = true;
    });
    setEditing(row);
    setForm({ userId: row.platform_user_id, selections });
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
      return;
    }
    setExpandedMenus((current) => ({ ...current, [menu.key]: true }));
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

  const save = async (event) => {
    event.preventDefault();
    if (!form.userId) return toast.error('Select a platform user.');
    const checkedSubmenus = Object.entries(form.selections);
    if (!checkedSubmenus.length) return toast.error('Select at least one menu item and permission.');
    if (checkedSubmenus.some(([, actions]) => !actions.length)) return toast.error('Choose at least one action for every selected submenu.');

    const grants = checkedSubmenus.flatMap(([key, actions]) => {
      const [menuKey, submenuKey] = key.split('.');
      return actions.map((action) => ({ menuKey, submenuKey, action }));
    });
    setSaving(true);
    try {
      await axiosClient.put('/platform/access', { userId: form.userId, grants });
      toast.success(editing ? 'Access updated.' : 'Access granted.');
      close();
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save access.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`Remove all access for ${row.platform_user_name}?`)) return;
    try {
      await axiosClient.delete(`/platform/access/${row.platform_user_id}`);
      toast.success('Access removed.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to remove access.');
    }
  };

  const labelFor = (menuKey, submenuKey) => hierarchy
    .find((menu) => menu.key === menuKey)?.subItems
    .find((subItem) => subItem.key === submenuKey)?.label || submenuKey;

  return <div style={{ maxWidth: 1180, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
      <div><h1 style={{ margin: 0 }}>Roles and Permissions</h1><p className="muted">Select a platform user, then grant access by menu, submenu, and action.</p></div>
      <button className="primary" onClick={startNew}><Plus size={17} /> Give Access</button>
    </div>

    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ textAlign: 'left', background: '#f8fafc' }}><th style={{ padding: 14 }}>Platform User</th><th>Menu</th><th>Submenu</th><th>Actions</th><th style={{ padding: 14 }}>Manage</th></tr></thead>
        <tbody>{accessByUser.length ? accessByUser.map((row) => <tr key={row.platform_user_id} style={{ borderTop: '1px solid var(--line)' }}>
          <td style={{ padding: 14, fontWeight: 600 }}>{row.platform_user_name}</td>
          <td>{[...new Set(row.grants.map((grant) => grant.menu_key))].map((menuKey) => <div key={menuKey}>{hierarchy.find((menu) => menu.key === menuKey)?.label || menuKey}</div>)}</td>
          <td>{row.grants.map((grant) => <div key={`${grant.menu_key}.${grant.submenu_key}.${grant.action_code}`}>{labelFor(grant.menu_key, grant.submenu_key)}</div>)}</td>
          <td>{row.grants.map((grant) => <div key={`${grant.menu_key}.${grant.submenu_key}.${grant.action_code}`} style={{ textTransform: 'capitalize' }}>{grant.action_code}</div>)}</td>
          <td style={{ padding: 14, whiteSpace: 'nowrap' }}><button title="Edit access" onClick={() => edit(row)}><Pencil size={17} /></button><button title="Remove access" onClick={() => remove(row)} style={{ color: '#dc2626', marginLeft: 10 }}><Trash2 size={17} /></button></td>
        </tr>) : <tr><td colSpan="5" className="muted" style={{ padding: 30, textAlign: 'center' }}>No user access has been granted yet.</td></tr>}</tbody>
      </table></div>
    </div>

    {open && <div role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()} style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(13,18,28,.55)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(100%, 760px)', maxHeight: '90vh', overflowY: 'auto', padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>{editing ? 'Edit Access' : 'Give Access'}</h2><button type="button" onClick={close}><X size={20} /></button></div>
        <div style={{ display: 'grid', gap: 16, marginTop: 20 }}>
          <label>Platform User<select required disabled={!!editing} value={form.userId} onChange={(event) => setForm({ ...form, userId: event.target.value })}><option value="">Select a platform user</option>{users.map((item) => <option key={item.platform_user_id} value={item.platform_user_id}>{item.platform_user_name}</option>)}</select></label>
          {user && <div className="muted">Role: <strong>{user.role}</strong></div>}
          {user && <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 14 }}><legend>Access hierarchy</legend>
            {hierarchy.map((menu) => <div key={menu.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700 }}><input type="checkbox" checked={!!expandedMenus[menu.key]} onChange={() => toggleMenu(menu)} />{menu.label}</label>
              {expandedMenus[menu.key] && <div style={{ margin: '10px 0 0 24px', display: 'grid', gap: 12 }}>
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
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={saving || !user}>{saving ? 'Saving...' : editing ? 'Update Access' : 'Save Access'}</button></div>
      </form>
    </div>}
  </div>;
}