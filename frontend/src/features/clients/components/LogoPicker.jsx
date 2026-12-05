/**
 * frontend/src/features/clients/components/LogoPicker.jsx
 *
 * Company logo picker with preview, used by Create Client and Edit Client.
 * Checks type/size up front for quick feedback; the server re-checks.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { LOGO_ACCEPT, checkLogoFile, assetUrl, companyInitials } from '../../../utils/branding';

/**
 * @param {Object} props
 * @param {File|null} [props.file]        - locally chosen file (Create Client: uploaded after creation)
 * @param {string|null} [props.logoUrl]   - existing logo (Edit Client)
 * @param {string} [props.companyName]    - for the initials fallback
 * @param {(file: File) => void} props.onPick
 * @param {() => void} [props.onRemove]
 * @param {boolean} [props.busy]
 * @param {boolean} [props.disabled]
 */
export function LogoPicker({ file = null, logoUrl = null, companyName = '', onPick, onRemove, busy = false, disabled = false }) {
  const input = useRef(null);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview || assetUrl(logoUrl);

  const handleChange = (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    const problem = checkLogoFile(picked);
    if (problem) {
      toast.error(problem);
      return;
    }
    onPick(picked);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div
        style={{
          width: 72, height: 72, borderRadius: 14, border: '1px dashed var(--pa-line-3, #cbd5e1)', background: shown ? 'var(--pa-surface-1, #fff)' : 'var(--pa-accent-tint, #fff7ed)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0,
          fontSize: 22, fontWeight: 800, color: 'var(--pa-accent-fg, #ea580c)',
        }}
      >
        {shown ? <img src={shown} alt="Company logo preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : companyInitials(companyName)}
      </div>
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input ref={input} type="file" accept={LOGO_ACCEPT} hidden onChange={handleChange} />
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => input.current?.click()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--pa-line-3, #cbd5e1)', background: 'var(--pa-surface-1, #fff)', fontSize: 13, fontWeight: 600, cursor: disabled || busy ? 'not-allowed' : 'pointer' }}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />} {shown ? 'Change logo' : 'Upload logo'}
          </button>
          {shown && onRemove && (
            <button
              type="button"
              disabled={disabled || busy}
              onClick={onRemove}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--pa-bad-line, #fecaca)', background: 'var(--pa-surface-1, #fff)', color: 'var(--pa-bad, #b91c1c)', fontSize: 13, fontWeight: 600, cursor: disabled || busy ? 'not-allowed' : 'pointer' }}
            >
              <Trash2 size={15} /> Remove
            </button>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--pa-text-3, #64748b)', marginTop: 6 }}>Optional. PNG, JPG, WebP or SVG, up to 1 MB.</div>
      </div>
    </div>
  );
}

export default LogoPicker;
