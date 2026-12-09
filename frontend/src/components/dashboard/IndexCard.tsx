import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { DeltaPayload, IndexPayload } from "../../lib/types";
import { INDEX_LABEL, INDEX_TONE, deltaTone, fmt, km2, pct } from "../../lib/format";

interface IndexCardProps {
  name: string;
  payload?: IndexPayload;
  delta?: DeltaPayload;
  compact?: boolean;
}

export default function IndexCard({ name, payload, delta, compact = false }: IndexCardProps) {
  const tone = INDEX_TONE[name] ?? "var(--color-signal)";
  const stats = payload?.stats;
  const movement = delta?.delta ?? 0;
  const Icon = Math.abs(movement) < 0.005 ? Minus : movement > 0 ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="group relative overflow-hidden border border-mist/15 bg-deep/40 p-5 transition-colors hover:border-mist/30">
      <div
        className="absolute inset-x-0 top-0 h-px opacity-70"
        style={{ background: `linear-gradient(90deg, ${tone}, transparent)` }}
      />
      <div className="flex items-start justify-between">
        <div>
          <p className="mono text-[9px]" style={{ color: tone }}>
            {INDEX_LABEL[name] ?? name.toUpperCase()}
          </p>
          <p className="mono mt-1 text-[8px] tracking-[0.12em] text-mist/45">{payload?.measures ?? "index"}</p>
        </div>
        <span className="grid h-8 w-8 place-items-center border border-mist/15" style={{ color: tone }}>
          <Icon size={14} />
        </span>
      </div>

      <div className="mt-6 flex items-end gap-3">
        <span className="font-display text-[2.6rem] leading-none text-paper tabular-nums">
          {fmt(stats?.mean, 3)}
        </span>
        <span className="mono mb-1.5 text-[8px] text-mist/50">mean</span>
      </div>

      {delta && (
        <div className="mt-3 flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums" style={{ color: deltaTone(delta.delta) }}>
            {delta.delta > 0 ? "+" : ""}
            {delta.delta.toFixed(3)}
          </span>
          <span className="mono text-[8px]">
            {delta.delta_percent > 0 ? "+" : ""}
            {delta.delta_percent.toFixed(1)}% vs before
          </span>
        </div>
      )}

      {!compact && (
        <div className="mt-6 grid grid-cols-3 gap-2 border-t border-mist/10 pt-4">
          <div>
            <p className="mono text-[8px] text-mist/40">p10</p>
            <p className="mt-1 font-mono text-xs text-paper/85 tabular-nums">{fmt(stats?.p10, 2)}</p>
          </div>
          <div>
            <p className="mono text-[8px] text-mist/40">p90</p>
            <p className="mt-1 font-mono text-xs text-paper/85 tabular-nums">{fmt(stats?.p90, 2)}</p>
          </div>
          <div>
            <p className="mono text-[8px] text-mist/40">valid px</p>
            <p className="mt-1 font-mono text-xs text-paper/85 tabular-nums">{pct(stats?.valid_percent, 0)}</p>
          </div>
        </div>
      )}

      {payload && Object.keys(payload.thresholds).length > 0 && (
        <p className="mono mt-3 text-[8px] leading-relaxed text-mist/40">
          {Object.entries(payload.thresholds)
            .map(([key, value]) => `${key.replace(/_/g, " ")}: ${km2(value)}`)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
