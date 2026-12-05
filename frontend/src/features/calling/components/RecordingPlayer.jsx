/**
 * frontend/src/features/calling/components/RecordingPlayer.jsx
 *
 * "Play" for a phone call's recording (Activities -> Calls). The file is
 * fetched with the login token, then played from a local blob.
 */

import React, { useEffect, useState } from 'react';
import { Loader2, PlayCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import { callingService } from '../services/callingService';

export default function RecordingPlayer({ call }) {
  const [src, setSrc] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  if (call?.provider !== 'tcn' || !(call.recording_object_key || call.recording_url)) return null;

  if (src) return <audio src={src} controls autoPlay style={{ height: 32, maxWidth: 220 }} />;

  const load = async () => {
    setLoading(true);
    try {
      setSrc(await callingService.getRecordingUrl(call.call_id || call.id));
    } catch (err) {
      let message = 'Could not load the recording.';
      try { message = JSON.parse(await err.response?.data?.text())?.error?.message || message; } catch (_) { /* keep default */ }
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button type="button" onClick={load} disabled={loading} title="Play recording"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 0, background: 'none', color: 'var(--pa-accent-fg, #f26b38)', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>
      {loading ? <Loader2 size={15} className="call-spin" /> : <PlayCircle size={15} />} Recording
    </button>
  );
}
