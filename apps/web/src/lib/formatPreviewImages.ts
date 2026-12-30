/** Local preview images for Design Studio and Create format pickers. */

export const FORMAT_PREVIEW_FALLBACK = '/formats/custom-format.jpg';

const FORMAT_PREVIEW_IMAGES: Record<string, string> = {
  'promo-bold': '/formats/promo-bold.jpg',
  'quote-card': '/formats/quote-card.jpg',
  'edu-carousel': '/formats/edu-carousel.jpg',
  testimonial: '/formats/testimonial.jpg',
  'thought-leader': '/formats/thought-leader.jpg',
  'promotional-design': '/formats/promotional-design.jpg',
  'promotional-ai-image': '/formats/promotional-ai-image.jpg',
  'educational-carousel': '/formats/educational-carousel.jpg',
  'promotional-video': '/formats/promotional-video.jpg',
  'educational-design': '/formats/educational-design.jpg',
  'quote-ai-image': '/formats/quote-ai-image.jpg',
  'national-day-carousel': '/formats/national-day-carousel.jpg',
  'national-day-design': '/formats/national-day-design.jpg',
  'photo-highlight': '/formats/photo-highlight.jpg',
  'testimonial-ai-image': '/formats/testimonial-ai-image.jpg',
  'thought-leadership': '/formats/thought-leadership.jpg',
  thread: '/formats/thread.jpg',
};

export function formatPreviewSrc(id?: string | null, sourceImageUrl?: string | null): string {
  if (sourceImageUrl) return sourceImageUrl;
  if (id && FORMAT_PREVIEW_IMAGES[id]) return FORMAT_PREVIEW_IMAGES[id];
  return FORMAT_PREVIEW_FALLBACK;
}

export function formatPreviewAlt(label: string): string {
  return `${label} format preview`;
}

/**
 * Preview art for the 14 "Start from a format" video cards on the studio home.
 * Each file is a still built from licensed stock footage, laid out the way that
 * format renders (tier rows, 50/50 split, grids, columns, lists).
 */
export const VIDEO_FORMAT_PREVIEW_IDS = [
  'tier-list',
  'grid-cutout',
  'broll-grid',
  'green-screen',
  'do-dont',
  'two-column',
  'three-column',
  'logo-list',
  'this-or-that',
  'popout-card',
  'split-screen',
  'long-list',
  'animated-doc',
  'painterly-doc',
] as const;

export type VideoFormatPreviewId = (typeof VIDEO_FORMAT_PREVIEW_IDS)[number];

export function videoFormatPreviewSrc(previewId?: string | null): string {
  const id = String(previewId || '').trim();
  if ((VIDEO_FORMAT_PREVIEW_IDS as readonly string[]).includes(id)) return `/formats/video-${id}.webp`;
  return FORMAT_PREVIEW_FALLBACK;
}

/** Every preview file the format galleries reference, for build-time and test checks. */
export function allFormatPreviewFiles(): string[] {
  const files = new Set<string>([FORMAT_PREVIEW_FALLBACK, ...Object.values(FORMAT_PREVIEW_IMAGES)]);
  for (const id of VIDEO_FORMAT_PREVIEW_IDS) files.add(`/formats/video-${id}.webp`);
  return [...files].sort();
}
