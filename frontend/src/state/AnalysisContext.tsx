import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, ApiError } from "../lib/api";
import { defaultPeriods } from "../lib/format";
import type { AnalysisResult, Aoi, IndexName, Period } from "../lib/types";

interface AnalysisState {
  aoi: Aoi;
  setAoi: (aoi: Aoi) => void;
  before: Period;
  after: Period;
  setBefore: (period: Period) => void;
  setAfter: (period: Period) => void;
  indices: IndexName[];
  toggleIndex: (index: IndexName) => void;
  cloudMax: number;
  setCloudMax: (value: number) => void;
  result: AnalysisResult | null;
  status: "idle" | "loading" | "ready" | "error";
  error: { message: string; hint?: string } | null;
  run: () => Promise<AnalysisResult | null>;
  clearError: () => void;
  lastRunAt: string | null;
}

const DEFAULT_AOI: Aoi = {
  lat: -3.119,
  lon: -60.0217,
  sizeKm: 14,
  label: "Amazon Rainforest — Manaus",
};

const AnalysisContext = createContext<AnalysisState | null>(null);

const STORAGE_KEY = "terrasentinel.analysis.v1";

interface Stored {
  aoi?: Aoi;
  before?: Period;
  after?: Period;
  indices?: IndexName[];
  cloudMax?: number;
  result?: AnalysisResult | null;
}

function loadStored(): Stored {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Stored) : {};
  } catch {
    return {};
  }
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const stored = useRef(loadStored()).current;
  const periods = defaultPeriods();

  const [aoi, setAoi] = useState<Aoi>(stored.aoi ?? DEFAULT_AOI);
  const [before, setBefore] = useState<Period>(stored.before ?? periods.before);
  const [after, setAfter] = useState<Period>(stored.after ?? periods.after);
  const [indices, setIndices] = useState<IndexName[]>(stored.indices ?? ["ndvi", "ndwi", "mndwi"]);
  const [cloudMax, setCloudMax] = useState<number>(stored.cloudMax ?? 40);
  const [result, setResult] = useState<AnalysisResult | null>(stored.result ?? null);
  const [status, setStatus] = useState<AnalysisState["status"]>(stored.result ? "ready" : "idle");
  const [error, setError] = useState<AnalysisState["error"]>(null);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ aoi, before, after, indices, cloudMax, result }),
      );
    } catch {
      /* storage may be full: imagery data URLs are large */
    }
  }, [aoi, before, after, indices, cloudMax, result]);

  const run = useCallback(async () => {
    if (inFlight.current) return null;
    if (!aoi || !before.start || !after.start) {
      setError({ message: "Choose a location and both date windows first." });
      return null;
    }
    if (after.start <= before.start) {
      setError({ message: "The second date window must start after the first one." });
      return null;
    }
    inFlight.current = true;
    setStatus("loading");
    setError(null);
    try {
      const payload = await api.comparison({ aoi, before, after, indices, cloudMax });
      setResult(payload);
      setStatus("ready");
      setLastRunAt(new Date().toISOString());
      return payload;
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? "The analysis could not be completed.",
        hint: apiErr?.hint,
      });
      setStatus("error");
      return null;
    } finally {
      inFlight.current = false;
    }
  }, [aoi, before, after, indices, cloudMax]);

  const toggleIndex = useCallback((index: IndexName) => {
    setIndices((current) => {
      if (current.includes(index)) {
        return current.length === 1 ? current : current.filter((item) => item !== index);
      }
      return [...current, index];
    });
  }, []);

  const value = useMemo<AnalysisState>(
    () => ({
      aoi,
      setAoi,
      before,
      after,
      setBefore,
      setAfter,
      indices,
      toggleIndex,
      cloudMax,
      setCloudMax,
      result,
      status,
      error,
      run,
      clearError: () => setError(null),
      lastRunAt,
    }),
    [aoi, before, after, indices, toggleIndex, cloudMax, result, status, error, run, lastRunAt],
  );

  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): AnalysisState {
  const context = useContext(AnalysisContext);
  if (!context) throw new Error("useAnalysis must be used inside AnalysisProvider");
  return context;
}
