import { ROAST_NAMES } from "./product-details";

/** Four boxes, filled up to the roast level; the text alternative names the roast. */
export function RoastMeter({ level }: { level: 1 | 2 | 3 | 4 }) {
  return (
    <span className="roast" role="img" aria-label={`Tueste ${ROAST_NAMES[level].toLowerCase()}`}>
      {[1, 2, 3, 4].map((step) => (
        <span key={step} className={step <= level ? "on" : undefined} />
      ))}
    </span>
  );
}
