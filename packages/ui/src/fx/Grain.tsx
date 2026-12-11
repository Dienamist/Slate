import { useEffect, useState } from 'react';

const SAMPLE_FRAMES = 30;
const LOW_POWER_THRESHOLD_MS = 20;

/** True when the median frame time exceeds 20 ms. False until measured. */
export function useLowPower(): boolean {
  const [lowPower, setLowPower] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    const deltas: number[] = [];
    let frame = 0;
    let last = 0;

    const tick = (time: number): void => {
      if (last !== 0) deltas.push(time - last);
      last = time;
      if (deltas.length < SAMPLE_FRAMES) {
        frame = window.requestAnimationFrame(tick);
        return;
      }
      deltas.sort((a, b) => a - b);
      const median = deltas[Math.floor(deltas.length / 2)] ?? 0;
      if (median > LOW_POWER_THRESHOLD_MS) setLowPower(true);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return lowPower;
}

/** A 192px noise tile, rasterized once by the browser and repeated (cheap on old iPads, unlike a full-viewport live filter). */
function tile(baseFrequency: number): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='192' height='192'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${baseFrequency}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const GRAIN = tile(0.9);
const FIBRE = tile(0.02);

export function Grain({ fibre = false }: { fibre?: boolean }) {
  const lowPower = useLowPower();
  const showFibre = fibre && !lowPower;
  return (
    <>
      <div className="pk-grain" aria-hidden="true" style={{ backgroundImage: GRAIN }} />
      {showFibre && <div className="pk-grain pk-grain-fibre" aria-hidden="true" style={{ backgroundImage: FIBRE }} />}
    </>
  );
}
