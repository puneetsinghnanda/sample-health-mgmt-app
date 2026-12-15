/**
 * HMS-49 REQ-13, REQ-14: skeleton placeholders while data loads. The bars stand in for list rows on list
 * pages and for the content block on detail and form pages; a screen-reader-only "Loading…" is still
 * announced politely.
 */
export function Loading() {
  return (
    <div className="skeleton" aria-busy="true">
      <span className="sr-only" aria-live="polite">Loading…</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="skeleton-row" aria-hidden="true" />
      ))}
    </div>
  );
}
