'use client';

import { useEffect, useState } from 'react';
import { FORMAT_PREVIEW_FALLBACK, formatPreviewAlt } from '@/lib/formatPreviewImages';

type Props = {
  src: string;
  label: string;
  className?: string;
  /** Intrinsic size; reserves the box so the card does not shift while the image loads. */
  width?: number;
  height?: number;
  loading?: 'lazy' | 'eager';
};

export function FormatPreviewImage({ src, label, className, width, height, loading = 'lazy' }: Props) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCurrentSrc(src);
    setFailed(false);
  }, [src]);

  return (
    <span className={`si-format-preview ${failed ? 'is-fallback' : ''} ${className || ''}`.trim()}>
      {!failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={currentSrc}
          alt={formatPreviewAlt(label)}
          className="si-format-preview-img"
          loading={loading}
          decoding="async"
          width={width}
          height={height}
          onError={() => {
            if (currentSrc !== FORMAT_PREVIEW_FALLBACK) {
              setCurrentSrc(FORMAT_PREVIEW_FALLBACK);
              return;
            }
            setFailed(true);
          }}
        />
      ) : (
        <span className="si-format-preview-fallback" aria-hidden>
          {label.slice(0, 1)}
        </span>
      )}
    </span>
  );
}
