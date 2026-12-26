import type { PublicFaq } from '@/lib/publicFaqs';

export function FaqBlock({ faqs, title = 'Questions people ask' }: { faqs: PublicFaq[]; title?: string }) {
  return (
    <section className="public-faq home-glass-panel" aria-labelledby="public-faq-title">
      <h2 id="public-faq-title">{title}</h2>
      <div className="public-faq-list">
        {faqs.map((faq) => (
          <details key={faq.question} className="public-faq-item">
            <summary>{faq.question}</summary>
            <p className="aeo-speakable">{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
