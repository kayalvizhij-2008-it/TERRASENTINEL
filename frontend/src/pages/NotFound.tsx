import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="mono text-[9px] text-signal/70">404 · outside coverage</p>
        <h1 className="display mt-5 text-6xl text-paper">No signal here.</h1>
        <p className="mt-4 text-sm leading-relaxed text-mist/60">
          That path does not exist. The satellite only looks where you point it.
        </p>
        <Link to="/" className="btn btn-primary mt-8">
          <ArrowLeft size={14} /> Back to the surface
        </Link>
      </div>
    </div>
  );
}
