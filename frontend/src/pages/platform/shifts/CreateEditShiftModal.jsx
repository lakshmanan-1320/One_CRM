/**
 * frontend/src/pages/platform/shifts/CreateEditShiftModal.jsx
 *
 * Modal component for creating and editing platform dynamic shifts.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Clock,
  Calendar,
  Globe,
  CheckCircle2,
  AlertCircle,
  Moon,
  Sun,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useShiftStore } from '../../../features/shifts/store/useShiftStore';

const ALL_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const PRESETS = [
  { label: 'Mon – Fri', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] },
  { label: 'Mon – Sat', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] },
  { label: 'All 7 Days', days: [...ALL_DAYS] },
];

/**
 * Converts 24h "HH:mm" or "HH:mm:ss" to friendly 12h "hh:mm AM/PM" format.
 */
export function formatTime12h(timeStr) {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':');
  let hour = parseInt(h, 10);
  if (isNaN(hour)) return timeStr;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12;
  if (hour === 0) hour = 12;
  const padH = hour < 10 ? `0${hour}` : `${hour}`;
  return `${padH}:${m || '00'} ${ampm}`;
}

export default function CreateEditShiftModal({ isOpen, onClose, editingShift = null }) {
  const { createShift, updateShift, isSubmitting, fieldErrors, clearErrors } = useShiftStore();

  const [shiftName, setShiftName] = useState('');
  const [shiftCode, setShiftCode] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [workingDays, setWorkingDays] = useState([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
  ]);
  const [isActive, setIsActive] = useState(true);
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);

  useEffect(() => {
    if (isOpen) {
      clearErrors();
      if (editingShift) {
        setShiftName(editingShift.shift_name || '');
        setShiftCode(editingShift.shift_code || '');
        setStartTime((editingShift.start_time || '09:00:00').substring(0, 5));
        setEndTime((editingShift.end_time || '18:00:00').substring(0, 5));
        setTimezone(editingShift.timezone || 'Asia/Kolkata');
        setWorkingDays(
          Array.isArray(editingShift.working_days) && editingShift.working_days.length > 0
            ? editingShift.working_days
            : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
        );
        setIsActive(editingShift.is_active !== undefined ? editingShift.is_active : true);
        setCodeManuallyEdited(true);
      } else {
        setShiftName('');
        setShiftCode('');
        setStartTime('09:00');
        setEndTime('18:00');
        setTimezone('Asia/Kolkata');
        setWorkingDays(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
        setIsActive(true);
        setCodeManuallyEdited(false);
      }
    }
  }, [isOpen, editingShift, clearErrors]);

  if (!isOpen) return null;

  // Auto-slugify shift code from name if user hasn't edited code manually
  const handleNameChange = (e) => {
    const val = e.target.value;
    setShiftName(val);
    if (!codeManuallyEdited && !editingShift) {
      const slug = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .substring(0, 50);
      setShiftCode(slug);
    }
  };

  const handleToggleDay = (day) => {
    if (workingDays.includes(day)) {
      if (workingDays.length === 1) {
        toast.warning('A shift must have at least one working day.');
        return;
      }
      setWorkingDays(workingDays.filter((d) => d !== day));
    } else {
      setWorkingDays([...workingDays, day]);
    }
  };

  const isOvernight = startTime && endTime && startTime > endTime;
  const isZeroDuration = startTime && endTime && startTime === endTime;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!shiftName.trim()) {
      toast.error('Shift Name is required');
      return;
    }
    if (!shiftCode.trim()) {
      toast.error('Shift Code is required');
      return;
    }
    if (isZeroDuration) {
      toast.error('Start time and end time cannot be identical. Zero-duration shifts are not allowed.');
      return;
    }
    if (workingDays.length === 0) {
      toast.error('Please select at least one working day.');
      return;
    }

    const payload = {
      shift_name: shiftName.trim(),
      shift_code: shiftCode.trim().toLowerCase(),
      start_time: startTime,
      end_time: endTime,
      timezone: timezone.trim() || 'Asia/Kolkata',
      working_days: workingDays,
      is_active: isActive,
    };

    let res;
    if (editingShift) {
      res = await updateShift(editingShift.shift_id, payload);
    } else {
      res = await createShift(payload);
    }

    if (res.success) {
      toast.success(
        editingShift
          ? `Shift "${payload.shift_name}" updated successfully.`
          : `Shift "${payload.shift_name}" created successfully.`
      );
      onClose();
    } else {
      toast.error(res.error || 'Failed to save shift.');
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1050,
        padding: '20px',
      }}
    >
      <div
        style={{
          background: 'var(--pa-surface-1, #ffffff)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '620px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 50px -10px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--pa-surface-1, linear-gradient(to right, #ffffff, #f8fafc))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'var(--pa-accent-tint, #eff6ff)',
                color: 'var(--pa-accent-fg, #2563eb)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Clock size={22} />
            </div>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '18px',
                  fontWeight: '700',
                  color: 'var(--pa-text-1, #0f172a)',
                }}
              >
                {editingShift ? 'Edit Shift Configuration' : 'Create New Shift'}
              </h2>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
                Configure operating schedule, working days, and timezone.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--pa-text-4, #94a3b8)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <form
          onSubmit={handleSubmit}
          style={{
            padding: '24px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          {/* Shift Name & Shift Code */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: 'var(--pa-text-2, #334155)',
                  marginBottom: '6px',
                }}
              >
                Shift Name *
              </label>
              <input
                type="text"
                value={shiftName}
                onChange={handleNameChange}
                placeholder="e.g. Standard Morning Shift"
                required
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: `1px solid ${fieldErrors.shift_name ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
                  fontSize: '14px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {fieldErrors.shift_name && (
                <div style={{ color: 'var(--pa-bad, #ef4444)', fontSize: '12px', marginTop: '4px' }}>
                  {fieldErrors.shift_name}
                </div>
              )}
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '13px',
                  fontWeight: '600',
                  color: 'var(--pa-text-2, #334155)',
                  marginBottom: '6px',
                }}
              >
                Shift Code *
              </label>
              <input
                type="text"
                value={shiftCode}
                onChange={(e) => {
                  setShiftCode(e.target.value);
                  setCodeManuallyEdited(true);
                }}
                placeholder="e.g. morning_shift"
                required
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: `1px solid ${fieldErrors.shift_code ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
                  fontSize: '14px',
                  fontFamily: 'monospace',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {fieldErrors.shift_code && (
                <div style={{ color: 'var(--pa-bad, #ef4444)', fontSize: '12px', marginTop: '4px' }}>
                  {fieldErrors.shift_code}
                </div>
              )}
            </div>
          </div>

          {/* Timings (Start Time & End Time) */}
          <div
            style={{
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              borderRadius: '12px',
              padding: '16px',
            }}
          >
            <div
              style={{
                fontSize: '13px',
                fontWeight: '700',
                color: 'var(--pa-text-1, #1e293b)',
                marginBottom: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Clock size={16} style={{ color: 'var(--pa-accent-fg, #3b82f6)' }} />
              <span>Shift Timing Window</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: '600',
                    color: 'var(--pa-text-3, #64748b)',
                    marginBottom: '4px',
                  }}
                >
                  Start Time *
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    fontSize: '15px',
                    fontWeight: '600',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '4px' }}>
                  Preview: <strong>{formatTime12h(startTime)}</strong>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: '600',
                    color: 'var(--pa-text-3, #64748b)',
                    marginBottom: '4px',
                  }}
                >
                  End Time *
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: `1px solid ${isZeroDuration ? 'var(--pa-bad-line, #ef4444)' : 'var(--pa-line-3, #cbd5e1)'}`,
                    fontSize: '15px',
                    fontWeight: '600',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '4px' }}>
                  Preview: <strong>{formatTime12h(endTime)}</strong>
                </div>
              </div>
            </div>

            {/* Zero Duration Warning */}
            {isZeroDuration && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: 'var(--pa-bad-bg, #fef2f2)',
                  border: '1px solid var(--pa-bad-line, #fecaca)',
                  color: 'var(--pa-bad, #b91c1c)',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertCircle size={16} />
                <span>Start time and end time cannot be identical. Zero-duration shifts are not allowed.</span>
              </div>
            )}

            {/* Overnight Shift Banner */}
            {isOvernight && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: 'var(--pa-violet-bg, #f5f3ff)',
                  border: '1px solid var(--pa-violet-line, #ddd6fe)',
                  color: 'var(--pa-violet, #6d28d9)',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Moon size={16} />
                <span>
                  <strong>Overnight Shift Detected:</strong> Crosses midnight ({formatTime12h(startTime)} $\rightarrow$ {formatTime12h(endTime)} next morning). Handled as a single continuous shift.
                </span>
              </div>
            )}
          </div>

          {/* Timezone */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '13px',
                fontWeight: '600',
                color: 'var(--pa-text-2, #334155)',
                marginBottom: '6px',
              }}
            >
              Timezone
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  fontSize: '14px',
                  outline: 'none',
                  background: 'var(--pa-surface-1, #ffffff)',
                }}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST — India Standard Time, GMT+5:30) [Default]</option>
                <option value="UTC">UTC (Coordinated Universal Time)</option>
                <option value="America/New_York">America/New_York (EST / EDT)</option>
                <option value="Europe/London">Europe/London (GMT / BST)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST, GMT+4:00)</option>
                <option value="Asia/Singapore">Asia/Singapore (SGT, GMT+8:00)</option>
              </select>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '4px' }}>
              All dynamic duty evaluations will convert server time to this timezone.
            </div>
          </div>

          {/* Working Days */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '8px',
              }}
            >
              <label
                style={{
                  fontSize: '13px',
                  fontWeight: '600',
                  color: 'var(--pa-text-2, #334155)',
                }}
              >
                Working Days ({workingDays.length} selected) *
              </label>

              {/* Quick Presets */}
              <div style={{ display: 'flex', gap: '6px' }}>
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setWorkingDays([...p.days])}
                    style={{
                      background: 'var(--pa-fill-2, #f1f5f9)',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '11px',
                      fontWeight: '600',
                      color: 'var(--pa-text-2, #475569)',
                      cursor: 'pointer',
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(75px, 1fr))',
                gap: '8px',
              }}
            >
              {ALL_DAYS.map((day) => {
                const isSelected = workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleToggleDay(day)}
                    style={{
                      padding: '10px 6px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: '700',
                      border: isSelected ? '1.5px solid var(--pa-accent, #2563eb)' : '1px solid var(--pa-line-2, #e2e8f0)',
                      background: isSelected ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-surface-1, #ffffff)',
                      color: isSelected ? 'var(--pa-accent-fg, #1d4ed8)' : 'var(--pa-text-3, #64748b)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      textAlign: 'center',
                    }}
                  >
                    {day.substring(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Status Switch */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 16px',
              background: 'var(--pa-fill-1, #f8fafc)',
              borderRadius: '10px',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
            }}
          >
            <div>
              <div style={{ fontSize: '14px', fontWeight: '600', color: 'var(--pa-text-1, #1e293b)' }}>
                Shift Status: {isActive ? 'Active' : 'Inactive'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                {isActive
                  ? 'Employees can be assigned and evaluated on this shift.'
                  : 'Inactive shifts are paused and exclude employees from duty.'}
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              onClick={() => setIsActive(!isActive)}
              style={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                width: '44px',
                height: '24px',
                borderRadius: '9999px',
                backgroundColor: isActive ? '#10b981' : 'var(--pa-fill-3, #cbd5e1)',
                border: 'none',
                cursor: 'pointer',
                transition: 'background-color 0.2s ease',
                padding: '3px',
                outline: 'none',
                boxShadow: isActive ? '0 1px 3px rgba(16, 185, 129, 0.3)' : 'none',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
                  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                  transition: 'transform 0.2s ease',
                  transform: isActive ? 'translateX(20px)' : 'translateX(0px)',
                }}
              />
            </button>
          </div>

          {/* Modal Footer Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '12px',
              marginTop: '8px',
              paddingTop: '16px',
              borderTop: '1px solid var(--pa-line-1, #f1f5f9)',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: '10px 18px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                background: 'var(--pa-surface-1, #ffffff)',
                color: 'var(--pa-text-2, #475569)',
                fontSize: '14px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isZeroDuration}
              style={{
                padding: '10px 22px',
                borderRadius: '8px',
                border: 'none',
                background: isZeroDuration ? 'var(--pa-fill-3, #94a3b8)' : 'var(--accent, #f26b38)',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: '700',
                cursor: isZeroDuration || isSubmitting ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: isZeroDuration ? 'none' : '0 2px 8px rgba(242, 107, 56, 0.3)',
              }}
            >
              {isSubmitting && <Loader2 size={16} className="spin" />}
              <span>{editingShift ? 'Save Changes' : 'Create Shift'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
