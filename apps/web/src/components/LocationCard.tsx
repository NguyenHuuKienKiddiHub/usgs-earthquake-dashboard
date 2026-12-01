import { COPY } from '../copy';

/** Shown next to the browser's location prompt (criterion 2). */
export function LocationCard() {
  return (
    <section className="locate-card" aria-labelledby="locate-title">
      <h2 id="locate-title">{COPY['locate.title']}</h2>
      <p>{COPY['locate.reason']}</p>
    </section>
  );
}
