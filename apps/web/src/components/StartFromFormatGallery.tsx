'use client';

import { FormatPreviewImage } from '@/components/FormatPreviewImage';
import { formatPreviewSrc } from '@/lib/formatPreviewImages';

export type FormatGalleryItem = {
  id: string;
  label: string;
  description?: string;
  sourceImageUrl?: string;
  accent?: string;
};

type SingleProps = {
  items: FormatGalleryItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  multi?: false;
};

type MultiProps = {
  items: FormatGalleryItem[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  multi: true;
};

export function StartFromFormatGallery(props: SingleProps | MultiProps) {
  const { items } = props;

  return (
    <div className="si-format-gallery">
      {items.map((item) => {
        const selected = 'selectedIds' in props
          ? props.selectedIds.includes(item.id)
          : props.selectedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`si-format-card ${selected ? 'is-selected' : ''}`}
            style={{ '--format-accent': item.accent || 'var(--accent)' } as React.CSSProperties}
            aria-pressed={selected}
            onClick={() => {
              if ('onToggle' in props) props.onToggle(item.id);
              else props.onSelect(item.id);
            }}
          >
            <FormatPreviewImage
              src={formatPreviewSrc(item.id, item.sourceImageUrl)}
              label={item.label}
            />
            <span className="si-format-card-copy">
              <strong>{item.label}</strong>
              {item.description ? <span>{item.description}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
