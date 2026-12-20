'use client';

import { ColdEmailCrowdHero } from '@/components/ui/cold-email-crowd-hero';

type Props = {
  loggedIn: boolean;
  apiLabel: string;
};

export function HomeHeroBanner({ loggedIn, apiLabel }: Props) {
  return (
    <ColdEmailCrowdHero
      brand="Social Imperialism"
      loggedIn={loggedIn}
      apiLabel={apiLabel}
      showNav={false}
      theme="imperial"
    />
  );
}
