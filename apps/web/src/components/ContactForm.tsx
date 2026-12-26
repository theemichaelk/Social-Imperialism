'use client';

import { useState } from 'react';
import { getApiBase } from '@/lib/api';
import { AUTHOR } from '@/lib/authorProfile';

const TOPICS = ['Product support', 'Billing', 'Sales', 'Partnership', 'Press'] as const;

export function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>('Product support');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('loading');
    setError('');
    const mailto = `mailto:${AUTHOR.email}?subject=${encodeURIComponent(`[${topic}] ${name}`)}&body=${encodeURIComponent(`${message}\n\nFrom: ${name} <${email}>`)}`;
    try {
      const res = await fetch(`${getApiBase()}/api/leads/capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          source: `contact-page:${topic}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        window.location.href = mailto;
        setStatus('done');
        return;
      }
      setStatus('done');
    } catch {
      window.location.href = mailto;
      setStatus('done');
    }
  }

  if (status === 'done') {
    return (
      <div className="home-glass-panel contact-form-card">
        <h2>Message ready</h2>
        <p>
          Thanks, {name || 'there'}. If your email app opened, send the note so we have the full message.
          You can also write directly to {AUTHOR.email}.
        </p>
      </div>
    );
  }

  return (
    <form className="home-glass-panel contact-form-card" onSubmit={onSubmit}>
      <h2>Send a message</h2>
      <p className="contact-form-lead">Tell us what you need. We reply by email.</p>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
      </label>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label>
        Topic
        <select value={topic} onChange={(e) => setTopic(e.target.value as (typeof TOPICS)[number])}>
          {TOPICS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Message
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} required rows={5} />
      </label>
      {error && <p className="contact-form-error">{error}</p>}
      <button type="submit" className="btn primary home-btn-glow" disabled={status === 'loading'}>
        {status === 'loading' ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
