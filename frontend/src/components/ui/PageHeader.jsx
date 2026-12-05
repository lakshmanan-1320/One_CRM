import React from 'react';
import { ChevronRight } from 'lucide-react';
import heroArt from '../../assets/dashboard/hero-art.svg';

/**
 * Page header for the Super Admin area.
 *
 * variant:
 *  - "plain"  (default) crumb + title + subline, actions on the right
 *  - "banner" the Figma orange hero band (overview pages)
 *  - "split"  title on the left, `context` (live figures) in a panel on the right
 */
export function PageHeader({
  crumbs = [],
  title,
  subtitle,
  icon: Icon,
  actions,
  context,
  variant = 'plain',
  className = '',
}) {
  return (
    <header className={`ui-head ui-head--${variant} ${className}`}>
      {variant === 'banner' && <img className="ui-head-art" src={heroArt} alt="" aria-hidden="true" />}
      <div className="ui-head-main">
        {Icon && (
          <span className="ui-head-icon" aria-hidden="true">
            <Icon size={24} strokeWidth={1.8} />
          </span>
        )}
        <div style={{ minWidth: 0 }}>
          {crumbs.length > 0 && (
            <nav className="ui-head-crumb" aria-label="Breadcrumb">
              {crumbs.map((crumb, index) => (
                <React.Fragment key={`${crumb}-${index}`}>
                  {index > 0 && <ChevronRight size={12} aria-hidden="true" />}
                  {index === crumbs.length - 1 ? <b>{crumb}</b> : <span>{crumb}</span>}
                </React.Fragment>
              ))}
            </nav>
          )}
          <h1>{title}</h1>
          {subtitle && <p className="ui-head-sub">{subtitle}</p>}
        </div>
      </div>
      {context && variant === 'split' && <div className="ui-head-context">{context}</div>}
      {actions && <div className="ui-head-actions">{actions}</div>}
    </header>
  );
}

export default PageHeader;
