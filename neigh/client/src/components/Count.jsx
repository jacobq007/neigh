import { useEffect, useRef, useState } from 'react';
import { compact } from '../lib/format.js';

// A number that rolls when it changes: the old value slides out, the new one
// slides in from the direction it moved. Zero renders as nothing.
export default function Count({ value, hideZero = true }) {
  const [shown, setShown] = useState(value);
  const [roll, setRoll] = useState(null);
  const timer = useRef();

  useEffect(() => {
    if (value === shown) return;
    setRoll({ from: shown, to: value, dir: value > shown ? 'up' : 'down', key: Date.now() });
    setShown(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setRoll(null), 320);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const fmt = (n) => (hideZero && !n ? '' : compact(n));
  if (!roll) return <span className="count">{fmt(value)}</span>;
  return (
    <span className={`count rolling ${roll.dir}`} key={roll.key}>
      <span className="count-old" aria-hidden>
        {fmt(roll.from)}
      </span>
      <span className="count-new">{fmt(roll.to)}</span>
    </span>
  );
}
