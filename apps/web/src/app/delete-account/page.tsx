'use client';

import { useEffect } from 'react';

export default function DeleteAccountRedirectPage() {
  useEffect(() => {
    window.location.replace('/account-deletion');
  }, []);

  return (
    <div className="home-page public-static-page">
      <section className="home-section public-static-hero">
        <div className="home-container public-static-container">
          <p className="public-static-lead">Redirecting to account deletion instructions…</p>
          <p>
            <a href="/account-deletion">Continue to Delete your account</a>
          </p>
        </div>
      </section>
    </div>
  );
}
