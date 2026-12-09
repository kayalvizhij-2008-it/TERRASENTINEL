import { useCallback, useRef, useState } from "react";

interface CompareSliderProps {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel: string;
  afterLabel: string;
  beforeMeta?: string;
  afterMeta?: string;
}

export default function CompareSlider({
  beforeSrc,
  afterSrc,
  beforeLabel,
  afterLabel,
  beforeMeta,
  afterMeta,
}: CompareSliderProps) {
  const [position, setPosition] = useState(52);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const move = useCallback((clientX: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(100, Math.max(0, next)));
  }, []);

  return (
    <div
      ref={frame}
      className="group relative aspect-[4/3] w-full cursor-ew-resize touch-none select-none overflow-hidden border border-mist/15 bg-abyss"
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event.clientX);
      }}
      onPointerMove={(event) => {
        if (dragging.current) move(event.clientX);
      }}
      onPointerUp={(event) => {
        dragging.current = false;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
    >
      <img src={afterSrc} alt={`${afterLabel} satellite view`} className="absolute inset-0 h-full w-full object-cover" />

      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
        <img src={beforeSrc} alt={`${beforeLabel} satellite view`} className="h-full w-full object-cover" />
      </div>

      <div
        className="pointer-events-none absolute inset-y-0 z-20 w-px bg-pulse"
        style={{ left: `${position}%` }}
        aria-hidden
      >
        <span className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-pulse/80 bg-ink/85 backdrop-blur">
          <span className="flex items-center gap-1 text-pulse">
            <span className="block h-3 w-px bg-current" />
            <span className="block h-3 w-px bg-current" />
          </span>
        </span>
      </div>

      <div className="pointer-events-none absolute left-4 top-4 z-10 border border-mist/20 bg-ink/80 px-3 py-2 backdrop-blur">
        <p className="mono text-[8px] text-signal/80">before</p>
        <p className="mt-1 font-display text-sm text-paper">{beforeLabel}</p>
        {beforeMeta && <p className="mono mt-0.5 text-[8px] text-mist/50">{beforeMeta}</p>}
      </div>

      <div className="pointer-events-none absolute right-4 top-4 z-10 border border-mist/20 bg-ink/80 px-3 py-2 text-right backdrop-blur">
        <p className="mono text-[8px] text-pulse/80">after</p>
        <p className="mt-1 font-display text-sm text-paper">{afterLabel}</p>
        {afterMeta && <p className="mono mt-0.5 text-[8px] text-mist/50">{afterMeta}</p>}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between px-4 py-3">
        <span className="mono text-[8px] text-paper/70">drag to compare</span>
        <span className="mono text-[8px] text-paper/70">{Math.round(position)}% before</span>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={position}
        onChange={(event) => setPosition(Number(event.target.value))}
        aria-label="Comparison slider position"
        className="sr-only"
      />
    </div>
  );
}
