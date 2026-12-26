import Image from 'next/image';
import { NavAnchor } from '@/components/NavAnchor';
import { AUTHOR } from '@/lib/authorProfile';

export function AuthorByline({ compact = false }: { compact?: boolean }) {
  return (
    <NavAnchor href={AUTHOR.path} className={`author-byline${compact ? ' author-byline--compact' : ''}`}>
      <Image
        src={AUTHOR.image}
        alt={AUTHOR.imageAlt}
        width={compact ? 36 : 48}
        height={compact ? 36 : 48}
        unoptimized
        className="author-byline__img"
      />
      <span>
        <strong>{AUTHOR.displayName}</strong>
        {!compact && <em>{AUTHOR.jobTitle}</em>}
      </span>
    </NavAnchor>
  );
}
