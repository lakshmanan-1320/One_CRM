import React, { useState } from 'react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function LeadRulesTab({
  rules = [],
  onToggleRule
}) {
  const [localRules, setLocalRules] = useState(null);

  const displayRules = localRules || rules;

  const handleToggle = async (ruleId, currentActive) => {
    if (onToggleRule) {
      return onToggleRule(ruleId, currentActive);
    }
    try {
      await leadService.updateAssignmentRule(ruleId, { isActive: !currentActive });
      setLocalRules(prev =>
        (prev || rules).map(r => r.rule_id === ruleId ? { ...r, is_active: !currentActive } : r)
      );
      toast.success('Assignment rule updated.');
    } catch (err) {
      toast.error('Failed to update rule.');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-gray-900">Round Robin Auto-Assignment Settings</h2>
        <p className="text-sm text-gray-500">Configure deterministic, shift-aware rotation across active team members with concurrency locking.</p>
      </div>

      {displayRules.length === 0 ? (
        <p className="text-sm text-gray-500">No active assignment rules found.</p>
      ) : (
        displayRules.map((rule) => (
          <div key={rule.rule_id} className="border border-gray-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-gray-800">{rule.rule_name}</h3>
                <p className="text-xs text-gray-500">Type: {rule.rule_type} · Assignments completed: {rule.assignment_count}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-gray-600">Active Status</span>
                <button
                  onClick={() => handleToggle(rule.rule_id, rule.is_active)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 ${rule.is_active ? 'bg-blue-600 justify-end' : 'bg-gray-300 justify-start'}`}
                >
                  <div className="bg-white w-4 h-4 rounded-full shadow-md transform transition" />
                </button>
              </div>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg text-xs space-y-1.5 text-gray-600 border border-gray-200">
              <div className="font-semibold text-gray-700">Rotation Policy:</div>
              <p>• Only active users with role matching ({JSON.stringify(rule.eligible_role_codes)}) are eligible.</p>
              <p>• Cursor advances deterministically after each assignment to eliminate agent starvation.</p>
              <p>• Uses PostgreSQL <code className="bg-gray-200 px-1 py-0.5 rounded">SELECT ... FOR UPDATE</code> row-level locking to prevent race conditions during concurrent intake.</p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
