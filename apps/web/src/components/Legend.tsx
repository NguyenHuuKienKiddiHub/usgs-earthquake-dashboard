import { MAG_CLASSES, magRadius } from '../magnitude';

/** Static legend: five magnitude classes with sample dot sizes. */
export function Legend() {
  return (
    <div className="legend" role="group" aria-label="Magnitude legend">
      <h3>Magnitude</h3>
      <div className="leg-row">
        {MAG_CLASSES.map((cls) => {
          const size = magRadius(cls.sample) * 2;
          return (
            <div className="leg-item" key={cls.key}>
              <span className="leg-dot" style={{ width: size, height: size, background: cls.color }} />
              <span>{cls.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
