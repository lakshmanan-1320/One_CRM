import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Plus } from 'lucide-react';
import heroArt from '../../../assets/dashboard/hero-art.svg';
import { flattenNavigation } from '../../../utils/navigation';
import { greeting } from '../format';

const CREATE_PATTERN = /(^|\s)(create|new|add)\b/i;

/**
 * "Create new" targets: pages in the user's own navigation whose label or path
 * is a create action. Nothing appears that the user's menu does not grant.
 */
function createTargets(navigation) {
  return flattenNavigation(navigation)
    .filter((page) => CREATE_PATTERN.test(page.label) || /\/(create|new)(\/|$|\?)/.test(page.path))
    .slice(0, 6);
}

export function DashboardHero({ user, navigation, subline }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const targets = useMemo(() => createTargets(navigation), [navigation]);
  const displayName = user?.name || user?.platform_user_name || user?.user_name || '';
  const firstName = displayName.trim().split(/\s+/)[0] || 'there';

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !wrapRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <section className="dash-hero">
      <img className="dash-hero-art" src={heroArt} alt="" aria-hidden="true" />
      <div className="dash-hero-copy">
        <span className="dash-hero-greeting">{greeting()}, {firstName}</span>
        <h1>Let&apos;s keep your workspace moving.</h1>
        <p>{subline}</p>
      </div>
      <div className="dash-hero-side">
        <p className="dash-hero-quote">
          “Small steps every day lead to big results.”
        </p>
        {targets.length > 0 && (
          <div className="dash-create" ref={wrapRef}>
            <button
              type="button"
              className="dash-create-btn"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              <Plus size={16} strokeWidth={2.4} />
              <span>Create new</span>
            </button>
            {open && (
              <div className="dash-create-menu" role="menu">
                {targets.map((target) => (
                  <Link key={target.path} to={target.path} role="menuitem" className="dash-create-item" onClick={() => setOpen(false)}>
                    <span>
                      <b>{target.label}</b>
                      <small>{target.group}</small>
                    </span>
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default DashboardHero;
