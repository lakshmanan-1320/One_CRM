import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound, RefreshCw, Save, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { Avatar } from '../../components/ui/Avatar';
import './AccessPoliciesPage.css';

const unwrap = (response) => response.data?.data ?? response.data;
const itemKey = (menuKey, submenuKey = '') => `${menuKey}.${submenuKey || ''}`;
const flattenNavigationItems = (items = []) => items.flatMap((item) => [item, ...flattenNavigationItems(item.subItems || [])]);
const errorMessage = (error) => error.response?.data?.error?.message || 'Could not save access policy.';
const RECORD_SCOPES = ['own', 'direct_reports', 'team', 'role_tree', 'all'];
const scopeOptionsFor = (preference) => preference === 'role'
  ? ['own', 'role_tree', 'all']
  : ['own', 'direct_reports', 'team', 'all'];
const normalizeScope = (scope, preference) => preference === 'role'
  ? (['direct_reports', 'team'].includes(scope) ? 'role_tree' : scope)
  : (scope === 'role_tree' ? 'team' : scope);
const scopeLabel = (scope) => ({
  own: 'Own / assigned records',
  direct_reports: 'Me + direct reports',
  team: 'Me + full reporting tree',
  role_tree: 'Me + subordinate roles',
  all: 'All records',
}[scope] || 'Own / assigned records');
const hierarchyDescription = (preference) => preference === 'role'
  ? 'Choose this if access should follow the role levels you set. Users can see records assigned to people in lower roles.'
  : 'Choose this if access should follow each user’s Reports To setting. Users can see records assigned to people who report to them.';
const scopeDescription = (scope, preference, isTaskPage) => {
  const records = isTaskPage ? 'tasks' : 'records';
  if (scope === 'own') return `Shows only ${records} assigned to this user.`;
  if (scope === 'all') return `Shows ${records} assigned to everyone in the workspace.`;
  if (preference === 'role') return `Shows this user’s ${records}, plus ${records} assigned to users in roles below theirs.`;
  if (scope === 'direct_reports') return `Shows this user’s ${records}, plus ${records} assigned to their direct reports.`;
  return `Shows this user’s ${records}, plus ${records} assigned to everyone below them in the Reports To chain.`;
};

function navMap(grants = []) {
  const result = {};
  grants.forEach((grant) => {
    const menuKey = grant.menu_key ?? grant.menuKey;
    const submenuKey = grant.submenu_key ?? grant.submenuKey ?? '';
    const action = grant.action_code ?? grant.action;
    if (!menuKey || !action) return;
    const key = itemKey(menuKey, submenuKey);
    const actions = (result[key] ||= []);
    if (!actions.includes(action)) actions.push(action);
  });
  return result;
}
function navRows(selections, scopes = {}) {
  return Object.entries(selections).flatMap(([key, actions]) => {
    const [menuKey, submenuKey] = key.split('.');
    return actions.map((action) => ({ menuKey, submenuKey, action, scope: scopes[key] || 'own' }));
  });
}
function permMap(items = []) {
  const result = {};
  items.forEach((item) => { result[item.permissionCode ?? item.permission_code] = item.scope; });
  return result;
}
const NAV_MODULE_ALIASES = {
  tasks: { menu: 'activities', terms: ['task'] },
  calls: { menu: 'communication', terms: ['call_logs', 'call logs'] },
  meetings: { menu: 'activities', terms: ['meeting'] },
  activities: { menu: 'activities', terms: ['follow-up', 'followup', 'activity'] },
  field_force: { menu: 'field_sales', terms: ['field'] },
};
const titleCase = (value = '') => String(value).replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
function permissionLabel(permission) {
  const action = String(permission.action_name || '').toLowerCase();
  if (permission.permission_code === 'tasks.respond') return 'Respond to Assigned Tasks';
  const recordAction = { view: 'View records', create: 'Create records', edit: 'Edit records', update: 'Edit records', delete: 'Delete records' }[action];
  if (recordAction) return recordAction;
  if (action === 'assign') return `Assign ${permission.module_name === 'tasks' ? 'tasks' : permission.module_name === 'activities' ? 'follow-ups' : permission.module_name}`;
  return titleCase(permission.action_name);
}
function permissionPage(permission, navigation) {
  const moduleName = String(permission.module_name || permission.permission_code?.split('.')[0] || '').toLowerCase();
  const menu = navigation.find((item) => item.key === (NAV_MODULE_ALIASES[moduleName]?.menu || moduleName));
  if (!menu) return null;
  if (!menu.subItems?.length) return { menuKey: menu.key, submenuKey: '' };
  const action = String(permission.action_name || permission.permission_code?.split('.').at(-1) || '').toLowerCase();
  const tokens = NAV_MODULE_ALIASES[moduleName]?.terms || (moduleName === 'leads'
    ? action.includes('convert') ? ['conversion'] : ['all-lead', 'all leads', 'my-lead', 'my leads', 'team-lead', 'team leads']
    : moduleName === 'reports' ? ['report'] : [moduleName.replaceAll('_', '-')]);
  let submenu = menu.subItems.find((item) => tokens.some((token) => `${item.key} ${item.label}`.toLowerCase().includes(token)));
  if (!submenu && ['leads', 'activities'].includes(moduleName)) submenu = menu.subItems[0];
  if (!submenu) submenu = menu.subItems.find((item) => item.key === moduleName) || menu.subItems[0];
  return submenu ? { menuKey: menu.key, submenuKey: submenu.key } : null;
}

export default function AccessPoliciesPage() {
  const [catalog, setCatalog] = useState({ navigation: [], permissions: [] });
  const [hierarchyPreference, setHierarchyPreference] = useState('reporting');
  const [savingPreference, setSavingPreference] = useState(false);
  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);
  const [mode, setMode] = useState('role');
  const [roleId, setRoleId] = useState('');
  const [userId, setUserId] = useState('');
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [navigationSelections, setNavigationSelections] = useState({});
  const [navigationScopes, setNavigationScopes] = useState({});
  const [permissionScopes, setPermissionScopes] = useState({});
  const [permissionOverrides, setPermissionOverrides] = useState({});
  const [expandedMenus, setExpandedMenus] = useState({});
  const [expandedSubmenus, setExpandedSubmenus] = useState({});
  const [effectivePermissions, setEffectivePermissions] = useState([]);
  const [setupErrors, setSetupErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const policyRequestId = useRef(0);

  const permissionsByPage = useMemo(() => {
    const groups = {};
    catalog.permissions.forEach((permission) => {
      const target = permissionPage(permission, catalog.navigation);
      if (!target) return;
      (groups[itemKey(target.menuKey, target.submenuKey)] ||= []).push(permission);
    });
    return groups;
  }, [catalog.permissions, catalog.navigation]);
  const navigationForDisplay = useMemo(() => {
    return catalog.navigation.map((menu) => {
      const isLeadsMenu = String(menu.key || menu.module || '').toLowerCase() === 'leads';
      const seenAllLeads = new Set();
      const clean = (items = []) => items.flatMap((submenu) => {
        const label=String(submenu.label||'').trim().toLowerCase().replace(/\s+/g,' ');
        if(label==='reminder'||label==='reminders')return [];
        if(isLeadsMenu&&label==='all leads'){
          if(seenAllLeads.has(label))return [];
          seenAllLeads.add(label);
        }
        return [{...submenu,...(submenu.subItems?{subItems:clean(submenu.subItems)}:{})}];
      });
      return {...menu,subItems:clean(menu.subItems||[])};
    }).filter((menu) => menu.subItems.length > 0 || !menu.subItems?.length);
  }, [catalog.navigation]);
  const selectedRole = roles.find((role) => role.id === roleId);
  const selectedUser = users.find((user) => user.id === userId);

  const loadPolicy = async (nextMode = mode, nextId = nextMode === 'role' ? roleId : userId) => {
    if (!nextId) return;
    const requestId = ++policyRequestId.current;
    try {
      if (nextMode === 'role') {
        const response = await axiosClient.get(`/users/access-policies/roles/${nextId}`);
        const data = unwrap(response) || {};
        if (requestId !== policyRequestId.current) return;
        setNavigationSelections(navMap(data.navigation));
        setNavigationScopes(Object.fromEntries((data.navigation || []).map((grant) => [
          itemKey(grant.menu_key ?? grant.menuKey, grant.submenu_key ?? grant.submenuKey),
          normalizeScope(grant.scope || 'own', hierarchyPreference),
        ])));
        setPermissionScopes(Object.fromEntries(Object.entries(permMap(data.permissions)).map(([code, scope]) => [code, normalizeScope(scope, hierarchyPreference)])));
        setPermissionOverrides({});
        setOverrideEnabled(false);
        setEffectivePermissions([]);
      } else {
        const response = await axiosClient.get(`/users/access-policies/users/${nextId}`);
        const data = unwrap(response) || {};
        if (requestId !== policyRequestId.current) return;
        setNavigationSelections(navMap(data.navigation));
        setNavigationScopes(Object.fromEntries((data.navigation || []).map((grant) => [
          itemKey(grant.menu_key ?? grant.menuKey, grant.submenu_key ?? grant.submenuKey),
          normalizeScope(grant.scope || 'own', hierarchyPreference),
        ])));
        setPermissionScopes({});
        setPermissionOverrides(Object.fromEntries((data.permissionOverrides || []).map((item) => [
          item.permission_code,
          { effect: item.effect, scope: normalizeScope(item.scope || '', hierarchyPreference) },
        ])));
        setOverrideEnabled(Boolean(data.overrideEnabled));
        setEffectivePermissions((data.effectivePermissions || []).map((item) => ({ ...item, scope: normalizeScope(item.scope, hierarchyPreference) })));
      }
      setExpandedMenus({});
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load access policy.'); }
  };

  useEffect(() => {
    Promise.allSettled([
      axiosClient.get('/users/access-policies/catalog'),
      axiosClient.get('/users/roles'),
      axiosClient.get('/users'),
    ]).then((results) => {
      const [catalogResult, rolesResult, usersResult] = results;
      const errors = {};
      if (catalogResult.status === 'fulfilled') {
        const policyCatalog = unwrap(catalogResult.value) || { navigation: [], permissions: [] };
        setCatalog(policyCatalog);
        setHierarchyPreference(policyCatalog.hierarchyPreference === 'role' ? 'role' : 'reporting');
      } else {
        errors.catalog = catalogResult.reason.response?.data?.error?.message || 'Could not load menus and permissions.';
      }
      if (rolesResult.status === 'fulfilled') {
        const roleRows = unwrap(rolesResult.value) || [];
        const nonAdminRoles = roleRows.filter((role) => !role.is_client_admin);
        setRoles(nonAdminRoles);
        setRoleId(nonAdminRoles[0]?.id || '');
      } else {
        errors.roles = rolesResult.reason.response?.data?.error?.message || 'Could not load roles.';
      }
      if (usersResult.status === 'fulfilled') {
        const userRows = unwrap(usersResult.value) || [];
        const nonAdminUsers = userRows.filter((user) => !user.is_client_admin);
        setUsers(nonAdminUsers);
        setUserId(nonAdminUsers[0]?.id || '');
      } else {
        errors.users = usersResult.reason.response?.data?.error?.message || 'Could not load users.';
      }
      setSetupErrors(errors);
      Object.values(errors).forEach((message) => toast.error(message));
    })
      .finally(() => setLoading(false));
  }, []);

  const changeHierarchyPreference = async (mode) => {
    if (mode === hierarchyPreference) return;
    setSavingPreference(true);
    try {
      const response = await axiosClient.put('/users/access-policies/hierarchy-preference', { mode });
      const savedMode = unwrap(response)?.mode || mode;
      setHierarchyPreference(savedMode);
      setNavigationScopes((current) => Object.fromEntries(Object.entries(current).map(([key, scope]) => [key, normalizeScope(scope, savedMode)])));
      setPermissionScopes((current) => Object.fromEntries(Object.entries(current).map(([key, scope]) => [key, normalizeScope(scope, savedMode)])));
      setPermissionOverrides((current) => Object.fromEntries(Object.entries(current).map(([key, override]) => [key, { ...override, scope: normalizeScope(override.scope, savedMode) }])));
      setEffectivePermissions((current) => current.map((item) => ({ ...item, scope: normalizeScope(item.scope, savedMode) })));
      toast.success(`Workspace hierarchy now follows ${savedMode === 'role' ? 'Role Hierarchy' : 'Reports To'}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not update workspace hierarchy preference.');
    } finally { setSavingPreference(false); }
  };

  useEffect(() => {
    const selectedId = mode === 'role' ? roleId : userId;
    if (selectedId) loadPolicy(mode, selectedId);
  }, [mode, roleId, userId]);

  const toggleSubmenu = (menu, submenu) => {
    const key = itemKey(menu.key, submenu.key);
    // A submenu with children is a navigation group. It only needs view access
    // so the dropdown can appear; CRUD and record scope belong to its leaves.
    const actions = submenu.subItems?.length
      ? ['view']
      : submenu.actions || ['view', 'create', 'edit', 'delete'];
    const wasSelected = Object.hasOwn(navigationSelections, key);
    setNavigationSelections((current) => {
      const next = { ...current };
      if (Object.hasOwn(next, key)) delete next[key];
      else next[key] = [...actions];
      return next;
    });
    setNavigationScopes((current) => {
      const next = { ...current };
      if (wasSelected) delete next[key];
      else next[key] ||= 'own';
      return next;
    });
    const pagePermissions = submenu.subItems?.length ? [] : (permissionsByPage[key] || []);
    if (mode === 'role' && !wasSelected) {
      const actionScopePermissions = pagePermissions.filter((permission) => ['view', 'create', 'edit', 'update', 'delete'].includes(String(permission.action_name || '').toLowerCase()));
      setPermissionScopes((current) => ({
        ...current,
        ...Object.fromEntries(actionScopePermissions.map((permission) => [
          permission.permission_code,
          current[permission.permission_code] || ((permission.allowed_scopes || RECORD_SCOPES).includes('own') ? 'own' : (permission.allowed_scopes || RECORD_SCOPES)[0]),
        ])),
      }));
    } else if (mode === 'user' && !wasSelected) {
      const actionScopePermissions = pagePermissions.filter((permission) => ['view', 'create', 'edit', 'update', 'delete'].includes(String(permission.action_name || '').toLowerCase()));
      setPermissionOverrides((current) => ({
        ...current,
        ...Object.fromEntries(actionScopePermissions.map((permission) => [
          permission.permission_code,
          { effect: 'allow', scope: current[permission.permission_code]?.scope || 'own' },
        ])),
      }));
    } else if (wasSelected) {
      const permissionCodes = pagePermissions.map((permission) => permission.permission_code);
      setPermissionScopes((current) => Object.fromEntries(Object.entries(current).filter(([code]) => !permissionCodes.includes(code))));
      setPermissionOverrides((current) => Object.fromEntries(Object.entries(current).filter(([code]) => !permissionCodes.includes(code))));
    }
  };
  const toggleMenuPages = (menu) => {
    const pages = flattenNavigationItems(menu.subItems || []);
    const menuSelected = pages.some((submenu) => Object.hasOwn(navigationSelections, itemKey(menu.key, submenu.key)));
    pages.forEach((submenu) => {
      const isSelected = Object.hasOwn(navigationSelections, itemKey(menu.key, submenu.key));
      if (isSelected !== !menuSelected) toggleSubmenu(menu, submenu);
    });
  };
  const toggleStandalone = (menu) => {
    const key = itemKey(menu.key);
    const wasSelected = Object.hasOwn(navigationSelections, key);
    setNavigationSelections((current) => {
      const next = { ...current };
      if (Object.hasOwn(next, key)) delete next[key];
      else next[key] = [...(menu.actions || ['view', 'create', 'edit', 'delete'])];
      return next;
    });
    const actions = menu.actions || ['view', 'create', 'edit', 'delete'];
    setNavigationScopes((current) => {
      const next = { ...current };
      if (wasSelected) delete next[key];
      else next[key] ||= 'own';
      return next;
    });
    if (wasSelected) {
      const permissionCodes = (permissionsByPage[key] || []).map((permission) => permission.permission_code);
      setPermissionScopes((current) => Object.fromEntries(Object.entries(current).filter(([code]) => !permissionCodes.includes(code))));
      setPermissionOverrides((current) => Object.fromEntries(Object.entries(current).filter(([code]) => !permissionCodes.includes(code))));
    }
  };
  const toggleAction = (key, action) => {
    const enabled = (navigationSelections[key] || []).includes(action);
    setNavigationSelections((current) => {
      const actions = current[key] || [];
      const nextActions = enabled ? actions.filter((item) => item !== action) : [...actions, action];
      return { ...current, [key]: nextActions };
    });
    setNavigationScopes((current) => {
      const next = { ...current };
      if (!enabled) next[key] ||= 'own';
      return next;
    });
    const mapped = (permissionsByPage[key] || []).filter((permission) => {
      const name = String(permission.action_name || '').toLowerCase();
      return name === action || (action === 'edit' && name === 'update');
    });
    setPermissionScopes((current) => {
      const next = { ...current };
      if (enabled) mapped.forEach((permission) => delete next[permission.permission_code]);
      else mapped.forEach((permission) => { next[permission.permission_code] = current[permission.permission_code] || navigationScopes[key] || 'own'; });
      return next;
    });
    const overrideCodes = mapped.map((permission) => permission.permission_code);
    setPermissionOverrides((current) => {
      const next = { ...current };
      overrideCodes.forEach((code) => {
        if (enabled) delete next[code];
        else next[code] = { effect: 'allow', scope: navigationScopes[key] || 'own' };
      });
      return next;
    });
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const visibleNavigationKeys=new Set(catalog.navigation.flatMap((menu)=>menu.subItems?.length
        ?flattenNavigationItems(menu.subItems).map((item)=>itemKey(menu.key,item.key))
        :[itemKey(menu.key,'')]));
      const navigationGrants=navRows(navigationSelections,navigationScopes).filter((grant)=>visibleNavigationKeys.has(itemKey(grant.menuKey,grant.submenuKey)));
      if (mode === 'role') {
        const permissions = Object.entries(permissionScopes)
          .filter(([permissionCode]) => !['tasks.assign', 'activities.assign'].includes(permissionCode))
          .map(([permissionCode, scope]) => ({ permissionCode, scope }));
        await axiosClient.put(`/users/access-policies/roles/${roleId}`, { navigationGrants, permissions });
        toast.success(`Access policy saved for ${selectedRole?.name || 'role'}.`);
        await loadPolicy('role', roleId);
      } else {
        const permissionOverridesList = Object.entries(permissionOverrides)
          .filter(([permissionCode, value]) => value.effect && !['tasks.assign', 'activities.assign'].includes(permissionCode))
          .map(([permissionCode, value]) => ({ permissionCode, effect: value.effect, scope: value.effect === 'allow' ? value.scope : null }));
        await axiosClient.put(`/users/access-policies/users/${userId}`, {
          overrideEnabled,
          navigationGrants,
          permissionOverrides: permissionOverridesList,
        });
        toast.success(overrideEnabled ? `User access override saved for ${selectedUser?.name || 'user'}.` : 'User now inherits the role policy.');
        await loadPolicy('user', userId);
      }
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setSaving(false); }
  };

  const togglePermissionOverride = (permissionCode, effect, scope = 'own') => setPermissionOverrides((current) => {
    const next = { ...current };
    if (effect === 'inherit') delete next[permissionCode];
    else next[permissionCode] = { effect, scope: next[permissionCode]?.scope || scope };
    return next;
  });

  const setNavigationScope = (key, scope) => {
    const selectedActions = navigationSelections[key] || [];
    const permissionCodes = (permissionsByPage[key] || [])
      .filter((permission) => {
        const name = String(permission.action_name || '').toLowerCase();
        const action = name === 'update' ? 'edit' : name;
        if (['view', 'create', 'edit', 'delete'].includes(action)) return selectedActions.includes(action);
        return mode === 'role' ? Boolean(permissionScopes[permission.permission_code]) : permissionOverrides[permission.permission_code]?.effect === 'allow';
      })
      .map((permission) => permission.permission_code);
    setNavigationScopes((current) => ({ ...current, [key]: scope }));
    setPermissionScopes((current) => ({
      ...current,
      ...Object.fromEntries(permissionCodes.map((code) => [code, scope])),
    }));
    if (mode === 'user') setPermissionOverrides((current) => {
      const next = { ...current };
      permissionCodes.forEach((code) => {
        if (next[code]?.effect !== 'deny') next[code] = { effect: 'allow', scope };
      });
      return next;
    });
  };

  const renderNavigationActions = (key, actions) => {
    const selectedActions = navigationSelections[key] || [];
    const availableScopes = scopeOptionsFor(hierarchyPreference);
    const isTaskPage = key.toLowerCase().includes('task');
    return <div className="access-policy-page-action-settings">
      <div className="access-policy-page-action-list">
        {actions.map((action) => <label key={action}><input type="checkbox" disabled={mode === 'user' && !overrideEnabled} checked={selectedActions.includes(action)} onChange={() => toggleAction(key, action)} />{action}</label>)}
      </div>
      <label className="access-policy-page-scope"><span>Record scope for this page</span><select aria-label="Page record scope" disabled={!selectedActions.length || (mode === 'user' && !overrideEnabled)} value={navigationScopes[key] || 'own'} onChange={(event) => setNavigationScope(key, event.target.value)}>
        {availableScopes.map((scope) => <option key={scope} value={scope}>{scopeLabel(scope)}</option>)}
      </select><small>{scopeDescription(navigationScopes[key] || 'own', hierarchyPreference, isTaskPage)}</small></label>
    </div>;
  };

  const renderPagePermissions = (pageKey) => (permissionsByPage[pageKey] || []).filter((permission) => {
    const action = String(permission.action_name || '').toLowerCase();
    const moduleName = String(permission.module_name || '').toLowerCase();
    return !['view', 'create', 'edit', 'update', 'delete'].includes(action)
      && !(['tasks', 'activities'].includes(moduleName) && action === 'assign');
  }).map((permission) => {
    const code = permission.permission_code;
    const scopes = permission.allowed_scopes || RECORD_SCOPES;
    if (mode === 'role') {
      const value = permissionScopes[code] || '';
      return <div className="access-policy-inline-permission" key={code}>
        <label><input type="checkbox" checked={Boolean(value)} onChange={() => setPermissionScopes((current) => {
          const next = { ...current };
          if (next[code]) delete next[code];
          else next[code] = navigationScopes[pageKey] || (scopes.includes('own') ? 'own' : scopes[0]);
          return next;
        })} /><span>{permissionLabel(permission)}</span></label>
        <small>Uses page scope: {scopeLabel(value)}</small>
      </div>;
    }
    const override = permissionOverrides[code] || {};
    const effective = effectivePermissions.find((item) => item.permission_code === code);
    return <div className="access-policy-inline-permission" key={code}>
      <span className="access-policy-inline-label">{permissionLabel(permission)} <small>{effective?.scope ? `Effective: ${scopeLabel(effective.scope)}` : 'No role access'}</small></span>
      <select aria-label={`${permissionLabel(permission)} access`} disabled={!overrideEnabled} value={override.effect || 'inherit'} onChange={(event) => togglePermissionOverride(code, event.target.value, navigationScopes[pageKey] || 'own')}><option value="inherit">Inherit role</option><option value="allow">Allow</option><option value="deny">Deny</option></select>
      {override.effect === 'allow' && <small>Uses page scope: {scopeLabel(navigationScopes[pageKey])}</small>}
    </div>;
  });

  const renderSubmenu = (menu, submenu, depth = 0) => {
    const key = itemKey(menu.key, submenu.key);
    const submenuSelected = Object.hasOwn(navigationSelections, key);
    const children = submenu.subItems || [];
    const isGroup = children.length > 0;
    const isExpanded = Boolean(expandedSubmenus[key]);
    const pagePermissions = isGroup || ['all_leads', 'lead_conversion', 'conversion'].includes(submenu.key)
      || submenu.label?.trim().toLowerCase() === 'lead conversion'
      ? []
      : renderPagePermissions(key);
    return <div className="access-policy-submenu" key={submenu.key} style={{ marginLeft: depth ? `${depth * 20}px` : undefined }}>
      <div className="access-policy-submenu-top">
        <label className="access-policy-submenu-name"><input type="checkbox" disabled={mode === 'user' && !overrideEnabled} checked={submenuSelected} onChange={() => toggleSubmenu(menu, submenu)} />{submenu.label}</label>
        {submenuSelected && !isGroup && renderNavigationActions(key, submenu.actions || ['view', 'create', 'edit', 'delete'])}
        {children.length > 0 && <button type="button" className="access-policy-expand" aria-expanded={isExpanded} onClick={() => setExpandedSubmenus((current) => ({ ...current, [key]: !isExpanded }))}>{isExpanded ? '−' : '+'}</button>}
      </div>
      {submenuSelected && pagePermissions.length > 0 && <div className="access-policy-page-permissions"><div className="access-policy-record-scope-heading"><b>Additional access for {submenu.label}</b></div>{pagePermissions}</div>}
      {children.length > 0 && isExpanded && <div className="access-policy-submenus">{children.map((child) => renderSubmenu(menu, child, depth + 1))}</div>}
    </div>;
  };

  if (loading) return <div className="ui-page access-policy-page"><div className="ui-card access-policy-loading"><RefreshCw size={18} className="ap-spin" />Loading access policies...</div></div>;

  const subjectList = mode === 'role' ? roles : users;
  const subjectId = mode === 'role' ? roleId : userId;
  const grantedPages = Object.keys(navigationSelections || {}).length;

  return <div className="ui-page access-policy-page">
    <PageHeader
      crumbs={['User Management', 'Access Policies']}
      title="Access Policies"
      subtitle="Manage module actions and record visibility for every role and user in one place."
      icon={ShieldCheck}
      actions={<SegmentedTabs label="Policy type" value={mode} onChange={setMode} options={[{ value: 'role', label: 'Role policies', icon: Users }, { value: 'user', label: 'User overrides', icon: KeyRound }]} />}
    />
    <form onSubmit={save} className="ap-layout">
      <aside className="ap-rail">
        <section className="ui-card ap-subjects">
          <header><h2>{mode === 'role' ? 'Roles' : 'Users'}</h2><span>{subjectList.length}</span></header>
          {!subjectList.length && <p className="ap-muted">{mode === 'role' ? (setupErrors.roles ? 'Roles could not be loaded' : 'No assignable roles found') : (setupErrors.users ? 'Users could not be loaded' : 'No users found')}</p>}
          <ul role="listbox" aria-label={mode === 'role' ? 'Role' : 'User'}>
            {subjectList.map((item) => <li key={item.id}>
              <button type="button" role="option" aria-selected={subjectId === item.id} className={subjectId === item.id ? 'is-on' : ''} onClick={() => (mode === 'role' ? setRoleId(item.id) : setUserId(item.id))}>
                <Avatar name={item.name} />
                <span><b>{item.name}</b><small>{mode === 'user' ? (item.role_name || item.role) : `Level ${item.hierarchy_level ?? '–'}`}</small></span>
              </button>
            </li>)}
          </ul>
          <select className="ui-select ap-subject-select" aria-label={mode === 'role' ? 'Role' : 'User'} value={subjectId} onChange={(event) => (mode === 'role' ? setRoleId(event.target.value) : setUserId(event.target.value))}>
            {subjectList.map((item) => <option key={item.id} value={item.id}>{item.name}{mode === 'user' ? ` · ${item.role_name || item.role}` : ` · Level ${item.hierarchy_level}`}</option>)}
          </select>
        </section>
        {mode === 'user' && <section className="ui-card ap-override">
          <label className="ap-switch-row"><input type="checkbox" checked={overrideEnabled} onChange={(event) => setOverrideEnabled(event.target.checked)} /><span className="ap-switch" aria-hidden="true"><i /></span><span><b>Customize access for this user</b><small>{overrideEnabled ? 'Changes below apply only to this user.' : "This user inherits the selected role's access policy."}</small></span></label>
        </section>}
        <section className="ui-card ap-pref">
          <label className="ui-field"><span>Workspace data hierarchy</span><select className="ui-select" value={hierarchyPreference} disabled={savingPreference} onChange={(event) => changeHierarchyPreference(event.target.value)}>
            <option value="reporting">Reporting Hierarchy (Reports To)</option>
            <option value="role">Role Hierarchy</option>
          </select></label>
          <p>{hierarchyDescription(hierarchyPreference)}</p>
        </section>
      </aside>

      <section className="ui-card ui-card--flush ap-matrix">
        <header className="ap-matrix-head">
          <div><h2>Menu access and record scope</h2><p>Choose who can open each page, then choose whose records they can see. The explanation below each page updates when you choose a scope.</p></div>
          <span className="ap-count"><b>{grantedPages}</b> pages granted</span>
        </header>
        <div className={`access-policy-menu-list ${mode === 'user' && !overrideEnabled ? 'is-locked' : ''}`}>
          {navigationForDisplay.map((menu) => {
            const standalone = !menu.subItems?.length;
            const selected = Object.hasOwn(navigationSelections, itemKey(menu.key));
            const menuPages = flattenNavigationItems(menu.subItems || []);
            const selectedCount = menuPages.filter((page) => Object.hasOwn(navigationSelections, itemKey(menu.key, page.key))).length;
            const hasSelectedPage = selectedCount > 0;
            return <article className={`access-policy-menu ${hasSelectedPage || selected ? 'is-granted' : ''}`} key={menu.key}>
              <div className="access-policy-menu-head">
                {standalone
                  ? <label><input type="checkbox" disabled={mode === 'user' && !overrideEnabled} checked={selected} onChange={() => toggleStandalone(menu)} /><b>{menu.label}</b></label>
                  : <div className="access-policy-menu-expand-row"><input aria-label={`Select all ${menu.label} pages`} type="checkbox" disabled={mode === 'user' && !overrideEnabled} checked={hasSelectedPage} onChange={() => toggleMenuPages(menu)} /><button type="button" className="access-policy-expand" aria-expanded={Boolean(expandedMenus[menu.key])} onClick={() => setExpandedMenus((current) => ({ ...current, [menu.key]: !current[menu.key] }))}><span>{expandedMenus[menu.key] ? '−' : '+'}</span><b>{menu.label}</b><small>{selectedCount}/{menuPages.length} pages</small></button></div>}
                {standalone && selected && renderNavigationActions(itemKey(menu.key), menu.actions || ['view', 'create', 'edit', 'delete'])}
              </div>
              {!standalone && expandedMenus[menu.key] && <div className="access-policy-submenus">{menu.subItems.map((submenu) => renderSubmenu(menu, submenu))}</div>}
              {standalone && selected && renderPagePermissions(itemKey(menu.key)).length > 0 && <div className="access-policy-page-permissions access-policy-standalone-permissions">{renderPagePermissions(itemKey(menu.key))}</div>}
            </article>;
          })}
        </div>
        <footer className="access-policy-footer"><p><ShieldCheck size={15} /> Client Admin always retains full workspace access.</p><button type="submit" className="ui-btn ui-btn--primary" disabled={saving || (mode === 'role' ? !roleId : !userId)}><Save size={16} />{saving ? 'Saving...' : 'Save policy'}</button></footer>
      </section>
    </form>
  </div>;
}
