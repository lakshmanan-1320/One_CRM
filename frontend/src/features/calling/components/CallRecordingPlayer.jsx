import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import axiosClient from '../../../api/axiosClient';

// Global singleton event bus to pause other players when one starts
const playerEmitter = {
  activeId: null,
  listeners: new Set(),
  play(id) {
    this.activeId = id;
    this.listeners.forEach((fn) => fn(id));
  },
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },
};

const formatSeconds = (sec) => {
  if (!sec || isNaN(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

export default function CallRecordingPlayer({ callId, recordingUrl, duration = 0 }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration || 0);
  const [isLoading, setIsLoading] = useState(false);
  const [audioSrc, setAudioSrc] = useState(null);
  const audioRef = useRef(null);

  // Subscribe to singleton so only one player plays at a time
  useEffect(() => {
    const unsubscribe = playerEmitter.subscribe((activeId) => {
      if (activeId !== callId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    });
    return unsubscribe;
  }, [callId]);

  // Lazy load audio source on first play click
  const resolveAudioUrl = async () => {
    if (audioSrc) return audioSrc;
    setIsLoading(true);
    try {
      // Stream via API proxy with auth headers
      const res = await axiosClient.get(`/tenant/integrations/calling/calls/${callId}/recording`, {
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(res.data);
      setAudioSrc(blobUrl);
      return blobUrl;
    } catch (err) {
      // Fallback to direct recordingUrl if accessible
      if (recordingUrl) {
        setAudioSrc(recordingUrl);
        return recordingUrl;
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const togglePlay = async () => {
    if (!audioRef.current) return;

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    let src = audioSrc;
    if (!src) {
      src = await resolveAudioUrl();
      if (!src) return;
    }

    playerEmitter.play(callId);
    if (audioRef.current.src !== src) {
      audioRef.current.src = src;
    }
    audioRef.current.play().then(() => {
      setIsPlaying(true);
    }).catch((err) => {
      console.warn('Playback error:', err);
      setIsPlaying(false);
    });
  };

  const handleTimeUpdate = () => {
    if (!audioRef.current) return;
    setCurrentTime(audioRef.current.currentTime);
    if (audioRef.current.duration && !isNaN(audioRef.current.duration)) {
      setTotalDuration(audioRef.current.duration);
    }
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleSeek = (e) => {
    if (!audioRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const newTime = ratio * (totalDuration || 1);
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const progressPercent = totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0;

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        width: 148,
        userSelect: 'none',
      }}
    >
      <audio
        ref={audioRef}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
        preload="none"
      />

      <button
        type="button"
        onClick={togglePlay}
        disabled={isLoading}
        title={isPlaying ? 'Pause Recording' : 'Play Recording'}
        style={{
          width: 24,
          height: 24,
          minWidth: 24,
          borderRadius: '50%',
          border: 'none',
          backgroundColor: 'var(--pa-accent, #FF5C00)',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
          boxShadow: '0 2px 5px rgba(255, 92, 0, 0.3)',
          transition: 'transform 0.1s ease',
        }}
        onMouseDown={(e) => (e.currentTarget.style.transform = 'scale(0.92)')}
        onMouseUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
      >
        {isLoading ? (
          <Loader2 size={12} className="call-spin" />
        ) : isPlaying ? (
          <Pause size={11} fill="#ffffff" />
        ) : (
          <Play size={11} fill="#ffffff" style={{ marginLeft: 1.5 }} />
        )}
      </button>

      {/* Scrubber track */}
      <div
        onClick={handleSeek}
        style={{
          flex: 1,
          height: 5,
          backgroundColor: 'var(--pa-fill-3, #E2E8F0)',
          borderRadius: 999,
          position: 'relative',
          cursor: 'pointer',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            width: `${progressPercent}%`,
            backgroundColor: 'var(--pa-accent, #FF5C00)',
            borderRadius: 999,
          }}
        />
      </div>

      {/* Time Readout */}
      <span
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--pa-text-3, #64748B)',
          fontFamily: 'monospace',
          minWidth: 26,
          textAlign: 'right',
        }}
      >
        {formatSeconds(isPlaying ? currentTime : totalDuration)}
      </span>
    </div>
  );
}

