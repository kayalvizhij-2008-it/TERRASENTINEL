import type { ReactNode } from "react";
import { AlertTriangle, Loader2, Satellite } from "lucide-react";

export function LoadingPanel({ title, steps }: { title: string; steps: string[] }) {
  return (
    <div className="border border-mist/15 bg-deep/30 p-8">
      <div className="flex items-center gap-3">
        <Loader2 className="animate-spin text-signal" size={18} />
        <div>
          <p className="font-display text-lg text-paper">{title}</p>
          <p className="mono mt-1 text-[9px]">streaming public COGs · computing indices</p>
        </div>
      </div>
      <ul className="mt-6 space-y-2">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-3 text-sm text-mist/60">
            <span className="mono text-[8px] text-signal/60">{String(index + 1).padStart(2, "0")}</span>
            {step}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ErrorPanel({
  message,
  hint,
  onRetry,
}: {
  message: string;
  hint?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="border border-alert/40 bg-alert/[0.06] p-6">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-alert" size={18} />
        <div className="min-w-0">
          <p className="font-display text-base text-paper">{message}</p>
          {hint && <p className="mt-2 text-sm leading-relaxed text-mist/70">{hint}</p>}
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-ghost mt-4 !py-2 !px-4 !text-[10px]">
              Retry analysis
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyPanel({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid place-items-center border border-dashed border-mist/20 bg-abyss/40 px-6 py-16 text-center">
      <Satellite className="text-mist/35" size={26} />
      <p className="mt-4 font-display text-xl text-paper">{title}</p>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-mist/60">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
