import type { View } from '../domain/views.ts';

export function EmptyView({ view }: { view: View }) {
  return (
    <>
      <h1>{view.heading}</h1>
      <section className="empty">
        <h2>{view.emptyTitle}</h2>
        <p>{view.emptyText}</p>
      </section>
    </>
  );
}
