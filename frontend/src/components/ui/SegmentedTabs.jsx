import React, { useRef } from 'react';

/**
 * Figma segmented control: a soft track with the active option as an
 * inverted pill. Arrow keys move between options (WAI-ARIA tabs pattern).
 *
 * options: [{ value, label, icon?, count? }]
 */
export function SegmentedTabs({ options = [], value, onChange, label = 'Views', className = '', size }) {
  const refs = useRef([]);

  const onKeyDown = (event, index) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % options.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = options.length - 1;
    onChange?.(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div className={`ui-seg ${className}`} role="tablist" aria-label={label} style={size === 'sm' ? { padding: 3 } : undefined}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            id={option.id}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="ui-seg-btn"
            style={size === 'sm' ? { height: 30, padding: '0 12px', fontSize: 12.5 } : undefined}
            onClick={() => onChange?.(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {Icon && <Icon size={15} />}
            {option.label}
            {option.count !== undefined && option.count !== null && (
              <span className={`ui-seg-count ${option.tone ? `ui-seg-count--${option.tone}` : ''}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedTabs;
