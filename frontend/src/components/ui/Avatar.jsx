import React from 'react';
import { getInitials } from '../../utils/navigation';

export function Avatar({ name, size, accent = false, title }) {
  return (
    <span
      className={`ui-avatar ${accent ? 'ui-avatar--accent' : ''} ${size === 'lg' ? 'ui-avatar--lg' : ''}`}
      title={title || name || undefined}
      aria-hidden={title ? undefined : 'true'}
    >
      {getInitials(name || '?')}
    </span>
  );
}

/** Up to `max` overlapping avatars plus a "+n" bubble. */
export function AvatarStack({ names = [], max = 4 }) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="ui-avatar-stack" title={names.join(', ')}>
      {shown.map((name, index) => <Avatar key={`${name}-${index}`} name={name} />)}
      {rest > 0 && <span className="ui-avatar">+{rest}</span>}
    </span>
  );
}

export default Avatar;
