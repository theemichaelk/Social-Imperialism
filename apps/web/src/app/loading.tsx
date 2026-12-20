export default function Loading() {
  return (
    <div className="dash-loading" role="status" aria-live="polite" style={{ minHeight: '40vh' }}>
      <div className="dash-loading-inner">
        <p style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '0.75rem' }}>
          Opening this page…
        </p>
      </div>
    </div>
  );
}
