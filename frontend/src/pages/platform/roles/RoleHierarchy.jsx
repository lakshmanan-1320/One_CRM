/**
 * frontend/src/pages/platform/roles/RoleHierarchy.jsx
 *
 * Organization Hierarchy -> Role Hierarchy.
 * Configures platform roles and their L1..Ln seniority levels. Role
 * *assignment* stays in User Management -> Add Users; permissions are managed separately.
 *
 * Level changes are never applied optimistically:
 *   pick target -> backend dry run -> "Are you sure?" -> PATCH -> reload.
 * The board only changes after the backend confirms the move.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Crown,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'react-toastify';
import useAuthStore from '../../../store/useAuthStore';
import { useRoleStore } from '../../../features/roles/store/useRoleStore';
import roleService from '../../../features/roles/services/roleService';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import RoleFormModal from './RoleFormModal';
import {
  UNRANKED_LEVEL,
  actorLevel,
  apiErrorMessage,
  isSuperAdminUser,
  levelLabel,
  pageActions,
} from '../../../features/roles/roleHierarchy';

const PAGE_PATH = '/platform/hierarchy/roles';

function ConflictList({ conflicts }) {
  if (!conflicts?.length) return null;
  return (
    <div className="rh-conflicts">
      <div className="rh-conflicts-title">
        <AlertTriangle size={14} /> {conflicts.length} reporting relationship(s) would break
      </div>
      <ul>
        {conflicts.slice(0, 8).map((c) => (
          <li key={`${c.user_id}-${c.manager_id}`}>
            <strong>{c.user_name}</strong> ({c.user_role_name || 'role'}, {levelLabel(c.user_level)}) reports to{' '}
            <strong>{c.manager_name}</strong> ({c.manager_role_name || 'role'}, {levelLabel(c.manager_level)})
          </li>
        ))}
      </ul>
      {conflicts.length > 8 && <div className="rh-muted">…and {conflicts.length - 8} more.</div>}
      <div className="rh-muted">Reassign these users in User Management first, then retry.</div>
    </div>
  );
}

export default function RoleHierarchy() {
  const user = useAuthStore((state) => state.user);
  const panel = useAuthStore((state) => state.panel);
  const navigation = useAuthStore((state) => state.navigation);
  const { roles, isLoading, isSubmitting, error, fetchRoles, createRole, updateRole, deleteRole, changeRoleLevel } =
    useRoleStore();

  const actions = pageActions(navigation, PAGE_PATH, user, panel);
  const canCreate = actions.includes('create');
  const canEdit = actions.includes('edit');
  const canDelete = actions.includes('delete');
  const isSuperAdmin = isSuperAdminUser(user, panel);
  const ownLevel = actorLevel(user, panel);

  // { open, role (edit) | null (create), level (preselected level on create) }
  const [formState, setFormState] = useState({ open: false, role: null, level: null });
  // { role, target, preview, loading, applying }
  const [pendingMove, setPendingMove] = useState(null);
  // { kind: 'delete', role }
  const [pendingAction, setPendingAction] = useState(null);

  useEffect(() => {
    fetchRoles({ includeInactive: true });
  }, [fetchRoles]);

  const maxLevel = useMemo(
    () => roles.reduce((max, role) => Math.max(max, Number(role.hierarchy_level) || 0), 1),
    [roles]
  );
  // A level exists only while at least one role sits in it — no empty lanes.
  // Levels L2..Lmax always exist (a level emptied by a move stays visible and
  // selectable). Only "Add role at new level" extends the hierarchy below Lmax.
  const lanes = useMemo(() => {
    const byLevel = new Map();
    for (let level = 2; level <= maxLevel; level += 1) byLevel.set(level, []);
    const unranked = [];
    roles.forEach((role) => {
      const level = Number(role.hierarchy_level);
      if (level === UNRANKED_LEVEL) unranked.push(role);
      else byLevel.set(level, [...(byLevel.get(level) || []), role]);
    });
    return { ranked: [...byLevel.entries()].sort(([a], [b]) => a - b), unranked };
  }, [roles, maxLevel]);

  /** Levels a role may be moved to (never L1; never at/above the actor). */
  // Only levels that already exist on the board; new levels are created
  // with a role via "Add role at new level".
  const targetLevelsFor = (role) =>
    lanes.ranked
      .map(([level]) => level)
      .filter((level) => level >= 2 && level !== role.hierarchy_level && (isSuperAdmin || level > ownLevel));

  // "New Role" offers only levels that already exist on the board. A new level
  // (max + 1) is offered only via "Add role at new level", where it is preselected.
  const existingLevelOptions = useMemo(
    () =>
      lanes.ranked
        .map(([level]) => level)
        .filter((level) => level >= 2 && (isSuperAdmin || level > ownLevel)),
    [lanes, isSuperAdmin, ownLevel]
  );
  const nextNewLevel = maxLevel + 1;
  const canCreateNewLevel = isSuperAdmin || nextNewLevel > ownLevel;
  const formLevelOptions =
    formState.level === nextNewLevel ? [...existingLevelOptions, nextNewLevel] : existingLevelOptions;

  const openCreate = (level) => {
    const allowed =
      level === nextNewLevel && canCreateNewLevel
        ? level
        : existingLevelOptions.includes(level)
          ? level
          : existingLevelOptions[existingLevelOptions.length - 1] ?? (canCreateNewLevel ? nextNewLevel : 0);
    setFormState({ open: true, role: null, level: allowed });
  };

  const isRoleEditable = (role) =>
    !role.is_locked &&
    (isSuperAdmin || role.hierarchy_level === UNRANKED_LEVEL || (ownLevel > 0 && role.hierarchy_level > ownLevel));

  // ── Level change: preview -> confirm -> apply ───────────────────────────────
  const requestLevelChange = async (role, target) => {
    if (target === role.hierarchy_level) return;
    setPendingMove({ role, target, preview: null, loading: true, applying: false });
    try {
      const preview = await roleService.previewRoleLevel(role.role_code, target);
      setPendingMove((current) => (current && current.role.role_code === role.role_code ? { ...current, preview, loading: false } : current));
    } catch (err) {
      setPendingMove(null);
      toast.error(apiErrorMessage(err, 'Unable to check the impact of this level change.'));
    }
  };

  const confirmLevelChange = async () => {
    if (!pendingMove?.preview?.can_apply) return;
    const { role, target } = pendingMove;
    setPendingMove((current) => ({ ...current, applying: true }));
    const result = await changeRoleLevel(role.role_code, target);
    if (result.success) {
      toast.success(`${role.role_name} moved to ${levelLabel(target)}.`);
      setPendingMove(null);
    } else {
      // Keep the dialog open with the backend's latest evaluation; the board is unchanged.
      toast.error(result.error);
      setPendingMove((current) => ({
        ...current,
        applying: false,
        preview: result.details?.conflicts ? { ...current.preview, ...result.details, can_apply: false } : { ...current.preview, can_apply: false, errors: [{ code: 'ERROR', message: result.error }] },
      }));
    }
  };

  // ── Create / edit / delete ──────────────────────────────────────────────────
  const submitForm = async (payload) => {
    await saveRole(formState.role, payload);
  };

  const saveRole = async (role, payload) => {
    const result = role ? await updateRole(role.role_code, payload) : await createRole(payload);
    if (result.success) {
      toast.success(role ? `${payload.role_name} updated.` : `${payload.role_name} created.`);
      setFormState({ open: false, role: null, level: null });
      setPendingAction(null);
    } else {
      toast.error(result.error);
      setPendingAction(null);
    }
  };

  const confirmPendingAction = async () => {
    if (!pendingAction) return;
    const { role } = pendingAction;
    const result = await deleteRole(role.role_code);
    if (result.success) toast.success(`${role.role_name} deleted.`);
    else toast.error(result.error);
    setPendingAction(null);
  };

  // ── Rendering ────────────────────────────────────────────────────────────────
  const RoleCard = ({ role }) => {
    const editable = isRoleEditable(role);
    const targets = editable && canEdit ? targetLevelsFor(role) : [];
    const level = Number(role.hierarchy_level);
    const canMoveUp = targets.includes(level - 1);
    const canMoveDown = level > 0 && targets.includes(level + 1);
    const busy = pendingMove?.role.role_code === role.role_code;

    return (
      <div className={`rh-role-card ${role.is_locked ? 'rh-role-locked' : ''} ${!role.is_active ? 'rh-role-inactive' : ''}`}>
        <div className="rh-role-top">
          <div className="rh-role-name">
            {role.is_locked ? <Crown size={14} color="#f26b38" /> : <Shield size={14} color="#64748b" />}
            <span>{role.role_name}</span>
          </div>
          {role.is_locked && (
            <span className="rh-badge rh-badge-lock" title="Super Admin is permanently locked at L1">
              <Lock size={11} /> Locked
            </span>
          )}
        </div>
        <div className="rh-role-code">{role.role_code}</div>

        <div className="rh-badges">
          <span className="rh-badge"><Users size={11} /> {role.user_count} user{role.user_count === 1 ? '' : 's'}</span>
          {!role.is_active && <span className="rh-badge rh-badge-off">Inactive</span>}
          {role.violation_count > 0 && (
            <span className="rh-badge rh-badge-warn" title="Existing reporting lines where the manager is not more senior. They are preserved; fix them in User Management.">
              <AlertTriangle size={11} /> {role.violation_count} legacy violation{role.violation_count === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {(targets.length > 0 || (editable && (canEdit || canDelete))) && (
          <div className="rh-role-actions">
            {targets.length > 0 && (
              <>
                <button type="button" className="rh-icon-btn" title="Move one level more senior" disabled={!canMoveUp || busy} onClick={() => requestLevelChange(role, level - 1)}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="rh-icon-btn" title="Move one level more junior" disabled={!canMoveDown || busy} onClick={() => requestLevelChange(role, level + 1)}>
                  <ArrowDown size={14} />
                </button>
                <select
                  className="rh-move-select"
                  value=""
                  disabled={busy}
                  aria-label={`Move ${role.role_name} to level`}
                  onChange={(e) => e.target.value !== '' && requestLevelChange(role, Number(e.target.value))}
                >
                  <option value="">Move to…</option>
                  {targets.map((t) => (
                    <option key={t} value={t}>{levelLabel(t)}</option>
                  ))}
                </select>
              </>
            )}
            <span style={{ flex: 1 }} />
            {editable && canEdit && (
              <button type="button" className="rh-icon-btn" title="Edit role" onClick={() => setFormState({ open: true, role, level: null })}>
                <Pencil size={14} />
              </button>
            )}
            {editable && canDelete && (
              <button
                type="button"
                className="rh-icon-btn rh-icon-danger"
                title={role.user_count ? 'Reassign users before deleting' : 'Delete role'}
                disabled={role.user_count > 0}
                onClick={() => setPendingAction({ kind: 'delete', role })}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const preview = pendingMove?.preview;

  return (
    <div className="rh-page">
      <div className="rh-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="rh-icon-box"><Layers size={22} color="#ffffff" /></div>
          <div>
            <h1 className="rh-title">Role Hierarchy</h1>
            <p className="rh-subtitle">Define platform roles and their seniority. Assign roles to users in User Management → Add Users.</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="rh-btn-secondary" onClick={() => fetchRoles({ includeInactive: true })} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'rh-spin' : ''} /> Refresh
          </button>
          {canCreate && (
            <button type="button" className="rh-btn-primary" onClick={() => openCreate(Math.max(maxLevel, 2))}>
              <Plus size={14} /> New Role
            </button>
          )}
        </div>
      </div>

      <div className="rh-info">
        <strong>How levels work:</strong> L1 is permanently reserved for Super Admin. A lower number is more senior, and
        several roles can share a level. A user's reporting manager must hold a strictly more senior level.
      </div>

      {error && !roles.length ? (
        <div className="rh-empty"><AlertTriangle size={28} color="#f26b38" /><p>{error}</p></div>
      ) : isLoading && !roles.length ? (
        <div className="rh-empty"><Loader2 size={28} className="rh-spin" color="#f26b38" /><p>Loading roles…</p></div>
      ) : (
        <div className="rh-board">
          {/* L1 is fixed: Super Admin is not part of the role catalog API. */}
          <section className="rh-lane rh-lane-root" aria-label="Level 1">
            <div className="rh-lane-label">
              <span className="rh-level-chip">L1</span>
              <span className="rh-muted">Root · locked</span>
            </div>
            <div className="rh-lane-roles">
              <div className="rh-role-card rh-role-locked">
                <div className="rh-role-top">
                  <div className="rh-role-name">
                    <Crown size={14} color="#f26b38" />
                    <span>Super Admin</span>
                  </div>
                  <span className="rh-badge rh-badge-lock" title="Super Admin is permanently locked at L1">
                    <Lock size={11} /> Locked
                  </span>
                </div>
                <div className="rh-muted">Platform root. Cannot be moved, edited, deleted or assigned here.</div>
              </div>
            </div>
          </section>

          {lanes.ranked.filter(([level]) => level !== 1).map(([level, laneRoles]) => (
            <section key={level} className="rh-lane" aria-label={`Level ${level}`}>
              <div className="rh-lane-label">
                <span className="rh-level-chip">{levelLabel(level)}</span>
              </div>
              <div className="rh-lane-roles">
                {laneRoles.length ? (
                  laneRoles.map((role) => <RoleCard key={role.role_code} role={role} />)
                ) : (
                  <div className="rh-lane-empty">
                    No roles at this level{canEdit || canCreate ? ' — use “Move to…” on a role, or ' : '.'}
                    {canCreate && (
                      <button type="button" className="rh-link-btn" onClick={() => openCreate(level)}>
                        create a role at {levelLabel(level)}
                      </button>
                    )}
                    {canCreate && '.'}
                  </div>
                )}
              </div>
            </section>
          ))}

          {/* A new level is created together with its first role — nothing is drawn until it is saved. */}
          {canCreate && canCreateNewLevel && (
            <button type="button" className="rh-add-level" onClick={() => openCreate(maxLevel + 1)}>
              <Plus size={14} /> Add role at new level {levelLabel(maxLevel + 1)}
            </button>
          )}

          {/* Draft roles (level 0) — shown only when any exist; place them with "Move to…". */}
          {lanes.unranked.length > 0 && (
            <section className="rh-lane rh-lane-unranked" aria-label="Unranked roles">
              <div className="rh-lane-label">
                <span className="rh-level-chip rh-level-chip-muted">Unranked</span>
                <span className="rh-muted">Draft · not assignable to users</span>
              </div>
              <div className="rh-lane-roles">
                {lanes.unranked.map((role) => <RoleCard key={role.role_code} role={role} />)}
              </div>
            </section>
          )}
        </div>
      )}

      <RoleFormModal
        open={formState.open}
        role={formState.role}
        initialLevel={formState.level}
        levelOptions={formLevelOptions}
        newLevel={formState.level === nextNewLevel ? nextNewLevel : null}
        saving={isSubmitting && !pendingAction}
        onCancel={() => setFormState({ open: false, role: null, level: null })}
        onSubmit={submitForm}
      />

      {/* Level change confirmation — nothing moves until the backend confirms. */}
      <ConfirmDialog
        open={Boolean(pendingMove)}
        title="Are you sure?"
        confirmLabel={`Move to ${pendingMove ? levelLabel(pendingMove.target) : ''}`}
        loading={pendingMove?.applying}
        confirmDisabled={!preview?.can_apply || pendingMove?.loading}
        onCancel={() => !pendingMove?.applying && setPendingMove(null)}
        onConfirm={confirmLevelChange}
      >
        {pendingMove && (
          <>
            <p style={{ margin: '0 0 10px' }}>
              Move <strong>{pendingMove.role.role_name}</strong> from <strong>{levelLabel(pendingMove.role.hierarchy_level)}</strong> to{' '}
              <strong>{levelLabel(pendingMove.target)}</strong>?
            </p>
            {pendingMove.loading ? (
              <div className="rh-muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Loader2 size={14} className="rh-spin" /> Checking reporting relationships…
              </div>
            ) : preview ? (
              <>
                <p style={{ margin: '0 0 6px' }}>
                  Affects {preview.affected_user_count} user{preview.affected_user_count === 1 ? '' : 's'} and{' '}
                  {preview.affected_relationship_count} reporting relationship{preview.affected_relationship_count === 1 ? '' : 's'}.
                </p>
                {preview.preserved_violation_count > 0 && (
                  <p className="rh-muted" style={{ margin: '0 0 6px' }}>
                    {preview.preserved_violation_count} existing violation(s) remain flagged and do not block this change.
                  </p>
                )}
                {(preview.errors || []).map((e) => (
                  <div key={e.code + e.message} className="rh-error-line"><AlertTriangle size={13} /> {e.message}</div>
                ))}
                <ConflictList conflicts={preview.conflicts} />
                {preview.can_apply && (
                  <p className="rh-muted" style={{ margin: '8px 0 0' }}>The change is saved only after the server validates it again.</p>
                )}
              </>
            ) : null}
          </>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title="Are you sure?"
        tone={pendingAction?.kind === 'delete' ? 'danger' : 'warning'}
        confirmLabel={pendingAction?.kind === 'delete' ? 'Delete Role' : 'Save Changes'}
        loading={isSubmitting}
        onCancel={() => !isSubmitting && setPendingAction(null)}
        onConfirm={confirmPendingAction}
      >
        {pendingAction?.kind === 'delete' && (
          <p style={{ margin: 0 }}>Delete the <strong>{pendingAction.role.role_name}</strong> role? It will be hidden and can no longer be assigned to users.</p>
        )}
      </ConfirmDialog>

      <style>{`
        .rh-page { width: 100%; max-width: 100%; margin: 0; padding: 0 28px 40px; box-sizing: border-box; color: #0f172a; }
        .rh-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
        .rh-icon-box { width: 44px; height: 44px; border-radius: 12px; background: #f26b38; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .rh-title { margin: 0; font-size: 22px; font-weight: 800; }
        .rh-subtitle { margin: 2px 0 0; font-size: 13px; color: #64748b; }
        .rh-info { background: #fff7ed; border: 1px solid #fed7aa; color: #7c2d12; border-radius: 10px; padding: 12px 14px; font-size: 13px; line-height: 1.5; margin-bottom: 18px; }
        .rh-board { display: flex; flex-direction: column; gap: 12px; }
        .rh-lane { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; display: grid; grid-template-columns: 170px 1fr; gap: 14px; align-items: start; }
        .rh-lane-root { border-color: #fed7aa; background: #fffaf5; }
        .rh-lane-unranked { background: #f8fafc; border-style: dashed; }
        .rh-lane-label { display: flex; flex-direction: column; gap: 6px; }
        .rh-level-chip { display: inline-flex; align-self: flex-start; padding: 4px 10px; border-radius: 999px; background: #0f172a; color: #ffffff; font-weight: 800; font-size: 13px; }
        .rh-level-chip-muted { background: #94a3b8; }
        .rh-lane-roles { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
        .rh-lane-empty { font-size: 12.5px; color: #94a3b8; font-style: italic; padding: 8px 0; }
        .rh-link-btn { border: none; background: none; padding: 0; color: #f26b38; font: inherit; font-style: normal; font-weight: 600; cursor: pointer; text-decoration: underline; }
        .rh-role-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #ffffff; display: flex; flex-direction: column; gap: 6px; }
        .rh-role-locked { border-color: #fdba74; }
        .rh-role-inactive { opacity: 0.7; }
        .rh-role-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .rh-role-name { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 14px; }
        .rh-role-code { font-size: 11.5px; color: #94a3b8; font-family: ui-monospace, monospace; }
        .rh-badges { display: flex; flex-wrap: wrap; gap: 6px; }
        .rh-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #f1f5f9; color: #475569; }
        .rh-badge-lock { background: #fff7ed; color: #c2410c; }
        .rh-badge-sup { background: #f5f3ff; color: #6d28d9; }
        .rh-badge-off { background: #f1f5f9; color: #64748b; text-decoration: line-through; }
        .rh-badge-warn { background: #fef2f2; color: #b91c1c; }
        .rh-role-actions { display: flex; align-items: center; gap: 6px; border-top: 1px solid #f1f5f9; padding-top: 8px; margin-top: 2px; }
        .rh-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 7px; border: 1px solid #e2e8f0; background: #ffffff; color: #334155; cursor: pointer; }
        .rh-icon-btn:hover:not(:disabled) { border-color: #f26b38; color: #f26b38; }
        .rh-icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .rh-icon-danger:hover:not(:disabled) { border-color: #dc2626; color: #dc2626; }
        .rh-move-select { height: 28px; border-radius: 7px; border: 1px solid #e2e8f0; font-size: 12px; padding: 0 6px; background: #ffffff; }
        .rh-add-level { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; border: 1px dashed #f26b38; color: #f26b38; background: #ffffff; border-radius: 8px; padding: 8px 14px; font-weight: 700; font-size: 13px; cursor: pointer; }
        .rh-btn-primary, .rh-btn-secondary { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 8px; font-weight: 700; font-size: 13px; cursor: pointer; }
        .rh-btn-primary { border: none; background: #f26b38; color: #ffffff; }
        .rh-btn-primary:disabled { background: #fdba74; cursor: not-allowed; }
        .rh-btn-secondary { border: 1px solid #cbd5e1; background: #ffffff; color: #334155; }
        .rh-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px; color: #64748b; }
        .rh-muted { font-size: 12.5px; color: #64748b; }
        .rh-error-line { display: flex; align-items: center; gap: 6px; color: #b91c1c; font-size: 13px; margin: 4px 0; }
        .rh-conflicts { margin-top: 8px; border: 1px solid #fecaca; background: #fef2f2; border-radius: 8px; padding: 10px 12px; }
        .rh-conflicts-title { display: flex; align-items: center; gap: 6px; font-weight: 700; color: #b91c1c; margin-bottom: 6px; }
        .rh-conflicts ul { margin: 0 0 6px; padding-left: 18px; font-size: 12.5px; }
        .rh-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 16px; }
        .rh-modal-card { background: #ffffff; border-radius: 12px; width: 100%; max-width: 500px; max-height: 90vh; overflow-y: auto; padding: 22px; box-shadow: 0 20px 45px rgba(15, 23, 42, 0.25); }
        .rh-modal-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
        @keyframes rh-spin { to { transform: rotate(360deg); } }
        .rh-spin { animation: rh-spin 1s linear infinite; }
        @media (max-width: 720px) {
          .rh-page { padding: 0 16px 32px; }
          .rh-lane { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
