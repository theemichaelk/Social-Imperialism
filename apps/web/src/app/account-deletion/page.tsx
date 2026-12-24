'use client';

import { PublicStaticPage } from '@/components/PublicStaticPage';
import { getAccountDeletionPageContent } from '@/lib/legalPages';

export default function AccountDeletionPage() {
  return (
    <PublicStaticPage
      {...getAccountDeletionPageContent()}
      actions={[
        { href: '/privacy', label: 'Privacy Policy' },
        { href: '/contact', label: 'Contact' },
        { href: '/login', label: 'Sign in to delete', primary: true },
      ]}
    />
  );
}
