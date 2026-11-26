import React, { useState, useEffect } from 'react';
import { Users, CheckCircle2, Phone, Sparkles, AlertCircle, UserCheck, ArrowRightLeft, Shield, FolderTree, LayoutGrid } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';
import { useAuth } from '../../../hooks/useAuth';
import { currentUserOption, getCurrentUserId } from '../../../utils/currentUser';

export default function TeamProgressView() {
  const { user } = useAuth();
  const currentUserId = getCurrentUserId(user);
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [groupByManager, setGroupByManager] = useState(true);
  const [reassignModalUser, setReassignModalUser] = useState(null);
  const [targetUserId, setTargetUserId] = useState('');
  const [reassignReason, setReassignReason] = useState('Team rebalance');
  const [submittingReassign, setSubmittingReassign] = useState(false);
  const selfAssignee = currentUserOption(user, teamMembers.map((member) => ({ ...member, id: member.userId, user_id: member.userId, name: member.userName, user_name: member.userName })));

  const fetchTeam = () => {
    setLoading(true);
    leadService
      .getTeamProgress()
      .then((res) => {
        setTeamMembers(res.data?.data || res.data || []);
      })
      .catch((err) => {
        console.warn('Failed to load team progress:', err.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTeam();
  }, []);

  const handleOpenReassign = (member) => {
    setReassignModalUser(member);
    setTargetUserId(currentUserId);
  };

  const handleExecuteReassign = async () => {
    if (!reassignModalUser || !targetUserId) {
      toast.error('Please select a target team member');
      return;
    }
    setSubmittingReassign(true);
    try {
      // Fetch leads owned by this user to pass IDs
      const leadsRes = await leadService.getLeads({ owner_user_id: reassignModalUser.userId, limit: 1000 });
      const leads = leadsRes.data?.data || leadsRes.data || [];
      const leadIds = leads.map((l) => l.lead_id || l.id).filter(Boolean);

      if (leadIds.length === 0) {
        toast.info('No active leads to reassign for this user');
        setReassignModalUser(null);
        return;
      }

      await leadService.bulkAssign({
        leadIds,
        userId: targetUserId,
        reason: reassignReason || 'Manager reassignment'
      });
      toast.success(`Successfully reassigned ${leadIds.length} lead(s)`);
      setReassignModalUser(null);
      fetchTeam();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to reassign leads');
    } finally {
      setSubmittingReassign(false);
    }
  };

  if (loading) {
    return <div className="py-8 text-center text-sm text-gray-500">Loading team progress...</div>;
  }

  if (teamMembers.length === 0) {
    return (
      <div className="bg-white dark:bg-gray-800 p-8 rounded-xl border border-gray-200 dark:border-gray-700 text-center text-gray-400">
        <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
        No team members found with assigned leads.
      </div>
    );
  }

  // Group members by managerName
  const groupedByManager = teamMembers.reduce((acc, m) => {
    const mgr = m.managerName || 'Top Level / Direct Admin';
    if (!acc[mgr]) acc[mgr] = [];
    acc[mgr].push(m);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* View Header with Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-gray-200 dark:border-gray-700">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            Team Leads & Manager Overview
          </h3>
          <p className="text-xs text-gray-500">
            Monitor pipeline distribution across team members and rebalance workloads
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupByManager(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              groupByManager
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/50 dark:border-indigo-700 dark:text-indigo-300'
                : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            Grouped by Manager
          </button>
          <button
            type="button"
            onClick={() => setGroupByManager(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              !groupByManager
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/50 dark:border-indigo-700 dark:text-indigo-300'
                : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            All Members
          </button>
        </div>
      </div>

      {groupByManager ? (
        <div className="space-y-6">
          {Object.entries(groupedByManager).map(([managerName, members]) => {
            const managerTotalLeads = members.reduce((sum, m) => sum + (m.totalLeads || 0), 0);
            return (
              <div
                key={managerName}
                className="bg-gray-50 dark:bg-gray-800/40 rounded-xl p-4 border border-gray-200 dark:border-gray-700/80 space-y-4"
              >
                <div className="flex items-center justify-between pb-2 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-indigo-500" />
                    <div>
                      <h4 className="font-semibold text-gray-900 dark:text-white text-sm">
                        Manager: {managerName}
                      </h4>
                      <p className="text-[11px] text-gray-400">
                        {members.length} team member(s) &bull; {managerTotalLeads} total active leads
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {members.map((member) => (
                    <MemberCard
                      key={member.userId || member.email}
                      member={member}
                      onReassign={() => handleOpenReassign(member)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teamMembers.map((member) => (
            <MemberCard
              key={member.userId || member.email}
              member={member}
              onReassign={() => handleOpenReassign(member)}
            />
          ))}
        </div>
      )}

      {/* Reassign Modal */}
      {reassignModalUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl max-w-md w-full p-6 shadow-xl border border-gray-200 dark:border-gray-700 space-y-4">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
              <ArrowRightLeft className="w-5 h-5" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Reassign Leads
              </h3>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Reassign active leads from <strong>{reassignModalUser.userName || reassignModalUser.email}</strong> ({reassignModalUser.totalLeads} leads) to the currently signed-in user.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  New Assignee
                </label>
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {selfAssignee && <option value={selfAssignee.user_id || selfAssignee.id}>{selfAssignee.user_name || selfAssignee.name || selfAssignee.email}</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Reason for Reassignment
                </label>
                <input
                  type="text"
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  placeholder="e.g. Workload balancing, Leave cover"
                  className="w-full text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setReassignModalUser(null)}
                disabled={submittingReassign}
                className="px-4 py-2 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteReassign}
                disabled={submittingReassign || !targetUserId}
                className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg flex items-center gap-1.5"
              >
                {submittingReassign ? 'Reassigning...' : 'Confirm Reassign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MemberCard({ member, onReassign }) {
  const counts = member.statusCounts || {};
  return (
    <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between pb-3 border-b border-gray-100 dark:border-gray-700">
          <div>
            <h4 className="font-semibold text-gray-900 dark:text-white text-base">
              {member.userName || member.email}
            </h4>
            <p className="text-xs text-gray-400">{member.email}</p>
            {member.managerName && (
              <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                Mgr: {member.managerName}
              </span>
            )}
          </div>
          <div className="text-right">
            <span className="text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {member.totalLeads}
            </span>
            <p className="text-[10px] text-gray-400 uppercase tracking-wider">Leads</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="p-2 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">
            <div className="font-bold text-sm">{counts.new || 0}</div>
            <div className="text-[10px] uppercase">New</div>
          </div>
          <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">
            <div className="font-bold text-sm">{counts.contacted || 0}</div>
            <div className="text-[10px] uppercase">Contacted</div>
          </div>
          <div className="p-2 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
            <div className="font-bold text-sm">{counts.qualified || 0}</div>
            <div className="text-[10px] uppercase">Qualified</div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-50 dark:border-gray-750">
          <span>In Progress: <strong>{counts.in_progress || 0}</strong></span>
          <span>Won: <strong className="text-emerald-600">{counts.won || 0}</strong></span>
          <span>Lost: <strong className="text-gray-400">{counts.lost || 0}</strong></span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex justify-end">
        <button
          type="button"
          onClick={onReassign}
          disabled={!member.totalLeads}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg border border-indigo-200 dark:border-indigo-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <ArrowRightLeft className="w-3 h-3" />
          Reassign Leads
        </button>
      </div>
    </div>
  );
}
