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
