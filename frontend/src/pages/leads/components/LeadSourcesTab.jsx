import React, { useState } from 'react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function LeadSourcesTab({
  sources = [],
  onToggleSource
}) {
  const [localSources, setLocalSources] = useState(null);

  const displaySources = localSources || sources;

  const handleToggle = async (sourceId, currentActive) => {
    if (onToggleSource) {
      return onToggleSource(sourceId, currentActive);
    }
    try {
      await leadService.toggleSource(sourceId, !currentActive);
      setLocalSources(prev =>
        (prev || sources).map(s => s.lead_source_id === sourceId ? { ...s, active: !currentActive } : s)
      );
      toast.success('Source status updated.');
    } catch (err) {
      toast.error('Failed to toggle source.');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">Lead Sources Management</h2>
        <p className="text-sm text-gray-500">Enable or disable digital, social, paid ads, and direct lead sources for your workspace.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {displaySources.map((src) => (
          <div key={src.lead_source_id} className="p-4 border border-gray-200 rounded-xl flex items-center justify-between hover:border-gray-300 transition">
            <div>
              <div className="font-semibold text-gray-800">{src.name}</div>
              <div className="text-xs text-gray-400 mt-0.5">{src.source_code} · {src.source_type}</div>
            </div>
            <button
              onClick={() => handleToggle(src.lead_source_id, src.active)}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition duration-300 ${src.active ? 'bg-blue-600 justify-end' : 'bg-gray-300 justify-start'}`}
            >
              <div className="bg-white w-4 h-4 rounded-full shadow-md transform transition" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
