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
import PageHeader from '../../../components/ui/PageHeader';
import './role-hierarchy.css';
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
            <span className={`rh-role-icon ${role.is_locked ? 'rh-role-icon--crown' : ''}`}>{role.is_locked ? <Crown size={14} /> : <Shield size={14} />}</span>
            <span>{role.role_name}</span>
          </div>
          {role.is_locked && (
            <span className="ui-chip ui-chip--accent" title="Super Admin is permanently locked at L1">
              <Lock size={11} /> Locked
            </span>
          )}
        </div>
        <div className="rh-role-code">{role.role_code}</div>

        <div className="rh-badges">
          <span className="ui-chip ui-chip--muted"><Users size={11} /> {role.user_count} user{role.user_count === 1 ? '' : 's'}</span>
          {!role.is_active && <span className="ui-chip ui-chip--muted rh-chip-off">Inactive</span>}
          {role.violation_count > 0 && (
            <span className="ui-chip ui-chip--bad" title="Existing reporting lines where the manager is not more senior. They are preserved; fix them in User Management.">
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
  const rankedLanes = lanes.ranked.filter(([level]) => level !== 1);
  const totalUsers = roles.reduce((sum, role) => sum + (Number(role.user_count) || 0), 0);
  const violationTotal = roles.reduce((sum, role) => sum + (Number(role.violation_count) || 0), 0);

  return (
    <div className="ui-page rh-page">
      <PageHeader
        icon={Layers}
        crumbs={['Platform', 'Organization hierarchy', 'Roles']}
        title="Role hierarchy"
        subtitle="Define platform roles and their seniority. Assign roles to users in User Management → Add Users."
        actions={(
          <>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => fetchRoles({ includeInactive: true })} disabled={isLoading}>
              <RefreshCw size={15} className={isLoading ? 'rh-spin' : ''} /> Refresh
            </button>
            {canCreate && (
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => openCreate(Math.max(maxLevel, 2))}>
                <Plus size={15} /> New role
              </button>
            )}
          </>
        )}
      />

      <div className="rh-layout">
        <aside className="rh-aside">
          <div className="ui-card ui-card--tight rh-summary">
            <span className="rh-eyebrow">Structure</span>
            <div className="rh-summary-grid">
              <div><b>{rankedLanes.length + 1}</b><span>Levels</span></div>
              <div><b>{roles.length + 1}</b><span>Roles</span></div>
              <div><b>{totalUsers}</b><span>Users placed</span></div>
              <div><b className={violationTotal ? 'rh-warn-text' : ''}>{violationTotal}</b><span>Legacy violations</span></div>
            </div>
            {/* Mini ladder: roles per level */}
            <div className="rh-minimap" aria-hidden="true">
              <span className="rh-minimap-row">
                <i>L1</i><span style={{ width: '18%' }} />
              </span>
              {rankedLanes.map(([level, laneRoles]) => (
                <span key={level} className="rh-minimap-row">
                  <i>{levelLabel(level)}</i>
                  <span style={{ width: `${Math.max(6, (laneRoles.length / Math.max(1, ...rankedLanes.map(([, r]) => r.length))) * 100)}%` }} />
                </span>
              ))}
            </div>
          </div>

          <div className="ui-card ui-card--tight rh-rules">
            <span className="rh-eyebrow">How levels work</span>
            <ol>
              <li><b>L1</b> is permanently reserved for Super Admin.</li>
              <li>A <b>lower number</b> is more senior; several roles can share a level.</li>
              <li>A user&apos;s reporting manager must hold a <b>strictly more senior</b> level.</li>
              <li>Moves are checked by the server first; nothing changes until you confirm.</li>
            </ol>
          </div>
        </aside>

        <div className="rh-main">
          {error && !roles.length ? (
            <div className="ui-card ui-empty"><span className="ui-empty-icon"><AlertTriangle size={22} /></span><b>{error}</b></div>
          ) : isLoading && !roles.length ? (
            <div className="ui-card ui-empty"><Loader2 size={28} className="rh-spin" color="var(--orange-soft)" /><span>Loading roles…</span></div>
          ) : (
            <ol className="rh-ladder">
              {/* L1 is fixed: Super Admin is not part of the role catalog API. */}
              <li className="rh-step rh-step--root" aria-label="Level 1">
                <span className="rh-node">1</span>
                <div className="rh-level ui-card">
                  <div className="rh-level-head">
                    <div>
                      <h2>Level 1 <span className="rh-root">ROOT</span></h2>
                      <p>Platform root · locked</p>
                    </div>
                  </div>
                  <div className="rh-roles">
                    <div className="rh-role-card rh-role-locked">
                      <div className="rh-role-top">
                        <div className="rh-role-name">
                          <span className="rh-role-icon rh-role-icon--crown"><Crown size={14} /></span>
                          <span>Super Admin</span>
                        </div>
                        <span className="ui-chip ui-chip--accent" title="Super Admin is permanently locked at L1">
                          <Lock size={11} /> Locked
                        </span>
                      </div>
                      <div className="rh-muted">Cannot be moved, edited, deleted or assigned here.</div>
                    </div>
                  </div>
                </div>
              </li>

              {rankedLanes.map(([level, laneRoles]) => (
                <li key={level} className="rh-step" aria-label={`Level ${level}`}>
                  <span className="rh-node">{level}</span>
                  <div className="rh-level ui-card">
                    <div className="rh-level-head">
                      <div>
                        <h2>Level {level}</h2>
                        <p>
                          {laneRoles.length} role{laneRoles.length === 1 ? '' : 's'} ·{' '}
                          {laneRoles.reduce((sum, r) => sum + (Number(r.user_count) || 0), 0)} users
                        </p>
                      </div>
                      {canCreate && existingLevelOptions.includes(level) && (
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => openCreate(level)}>
                          <Plus size={14} /> Add role
                        </button>
                      )}
                    </div>
                    <div className="rh-roles">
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
                  </div>
                </li>
              ))}

              {/* A new level is created together with its first role — nothing is drawn until it is saved. */}
              {canCreate && canCreateNewLevel && (
                <li className="rh-step rh-step--add">
                  <span className="rh-node rh-node--add"><Plus size={14} /></span>
                  <button type="button" className="rh-add-level" onClick={() => openCreate(maxLevel + 1)}>
                    <b>Add role at new level {levelLabel(maxLevel + 1)}</b>
                    <span>The level is created together with its first role.</span>
                  </button>
                </li>
              )}
            </ol>
          )}

          {/* Draft roles (level 0) — shown only when any exist; place them with "Move to…". */}
          {lanes.unranked.length > 0 && (
            <section className="ui-card rh-unranked" aria-label="Unranked roles">
              <div className="rh-level-head">
                <div>
                  <h2>Unranked <span className="ui-chip ui-chip--muted">Draft</span></h2>
                  <p>Not assignable to users. Place them with “Move to…”.</p>
                </div>
              </div>
              <div className="rh-roles">
                {lanes.unranked.map((role) => <RoleCard key={role.role_code} role={role} />)}
              </div>
            </section>
          )}
        </div>
      </div>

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
    </div>
  );
}
