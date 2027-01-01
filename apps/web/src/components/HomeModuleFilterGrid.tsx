'use client';

import { useState } from 'react';
import { NavAnchor } from '@/components/NavAnchor';
import { ModuleVectorIcon } from '@/components/ModuleVectorIcon';

type FeatureItem = {
  id: string;
  href: string;
  label: string;
  section: string;
  hint?: string;
};

export function HomeModuleFilterGrid({ features }: { features: FeatureItem[] }) {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const categories = ['All', ...Array.from(new Set(features.map((f) => f.section)))];
  const visible =
    activeCategory === 'All'
      ? features
      : features.filter((f) => f.section === activeCategory);

  return (
    <>
      <div
        className="home-feature-filters"
        role="tablist"
        aria-label="Filter modules by category"
        data-reveal="up"
        style={{ ['--reveal-delay' as string]: '160ms' }}
      >
        {categories.map((cat) => {
          const count = cat === 'All' ? features.length : features.filter((f) => f.section === cat).length;
          const isSelected = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`home-feature-filter-btn ${isSelected ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat)}
            >
              <span>{cat}</span>
              <span className="home-feature-filter-count">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="home-feature-grid" data-reveal="up" style={{ ['--reveal-delay' as string]: '180ms' }}>
        {visible.map((f, idx) => (
          <NavAnchor
            key={f.id}
            href={f.href}
            className="home-feature-card home-feature-glow home-spotlight-card is-visible"
            style={{ ['--reveal-delay' as string]: `${(idx % 6) * 50}ms` }}
          >
            <span className="home-feature-icon home-feature-icon-svg">
              <ModuleVectorIcon id={f.id} size={20} />
            </span>
            <div className="home-feature-text">
              <div className="home-feature-section">{f.section}</div>
              <div className="home-feature-title">{f.label}</div>
              {f.hint && <div className="home-feature-hint">{f.hint}</div>}
            </div>
          </NavAnchor>
        ))}
      </div>
    </>
  );
}
