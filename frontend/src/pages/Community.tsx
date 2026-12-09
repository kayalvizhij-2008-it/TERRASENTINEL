import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Loader2, MapPin, Search, Send, TriangleAlert, X } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "../components/ui/State";
import { Reveal } from "../components/ui/TextReveal";
import { ApiError, communityReport, communityReports, locations, submitCommunityReport } from "../lib/api";
import { POLLUTION_CATEGORIES, severityColor, STATUS_LABEL } from "../lib/risk";
import { shortDate } from "../lib/format";
import type { CommunityReport, CommunityReportDetail, LocationRecord } from "../lib/types";

const SEVERITIES = ["low", "moderate", "high", "critical"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const STATUS_FILTERS = ["open", "in_review", "resolved"];

interface FormState {
  location_name: string;
  lat: string;
  lon: string;
  category: string;
  severity: string;
  description: string;
  reporter_name: string;
  contact_email: string;
}

const EMPTY_FORM: FormState = {
  location_name: "",
  lat: "",
  lon: "",
  category: "",
  severity: "",
  description: "",
  reporter_name: "",
  contact_email: "",
};

function validate(form: FormState, image: File | null): Partial<Record<keyof FormState | "image", string>> {
  const errors: Partial<Record<keyof FormState | "image", string>> = {};
  const name = form.location_name.trim();
  if (name.length < 3) errors.location_name = "Location name must be at least 3 characters.";
  else if (name.length > 160) errors.location_name = "Location name must be 160 characters or fewer.";

  if (form.lat !== "") {
    const value = Number(form.lat);
    if (Number.isNaN(value) || value < -90 || value > 90) errors.lat = "Latitude must be between -90 and 90.";
  }
  if (form.lon !== "") {
    const value = Number(form.lon);
    if (Number.isNaN(value) || value < -180 || value > 180) errors.lon = "Longitude must be between -180 and 180.";
  }
  if (!form.category) errors.category = "Choose a pollution category.";
  if (!form.severity) errors.severity = "Choose a severity.";

  const description = form.description.trim();
  if (description.length < 10) errors.description = "Description must be at least 10 characters.";
  else if (description.length > 2000) errors.description = "Description must be 2000 characters or fewer.";

  if (form.reporter_name.trim().length === 1) errors.reporter_name = "Reporter name needs at least 2 characters, or leave it empty.";
  if (form.reporter_name.trim().length > 80) errors.reporter_name = "Reporter name must be 80 characters or fewer.";

  if (form.contact_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email.trim())) {
    errors.contact_email = "Enter a valid email address.";
  }

  if (image) {
    if (!IMAGE_TYPES.includes(image.type)) errors.image = "Image must be JPG, PNG or WEBP.";
    else if (image.size > MAX_IMAGE_BYTES) errors.image = "Image must be 5 MB or smaller.";
  }
  return errors;
}

export default function Community() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; hint?: string } | null>(null);
  const [created, setCreated] = useState<CommunityReport | null>(null);

  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<{ message: string; hint?: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");

  const [detail, setDetail] = useState<CommunityReportDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);

  const errors = validate(form, image);
  const isValid = Object.keys(errors).length === 0;

  const loadReports = useCallback(() => {
    setLoading(true);
    setListError(null);
    communityReports({ limit: 50, status: statusFilter || undefined, category: categoryFilter || undefined })
      .then((payload) => setReports(payload.reports))
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setListError({
          message: apiErr?.message ?? "Community reports could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    locations({ limit: 100 })
      .then((payload) => setPlaces(payload.locations))
      .catch(() => setPlaces([]));
  }, []);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const setField = (key: keyof FormState, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const onImageChange = (file: File | null) => {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
    setImage(file);
    if (file && IMAGE_TYPES.includes(file.type)) {
      const url = URL.createObjectURL(file);
      previewRef.current = url;
      setImagePreview(url);
    } else {
      setImagePreview(null);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!isValid || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = new FormData();
      payload.set("location_name", form.location_name.trim());
      if (form.lat !== "") payload.set("lat", form.lat);
      if (form.lon !== "") payload.set("lon", form.lon);
      payload.set("category", form.category);
      payload.set("severity", form.severity);
      payload.set("description", form.description.trim());
      if (form.reporter_name.trim()) payload.set("reporter_name", form.reporter_name.trim());
      if (form.contact_email.trim()) payload.set("contact_email", form.contact_email.trim());
      if (image) payload.set("image", image);

      const report = await submitCommunityReport(payload);
      setCreated(report);
      onImageChange(null);
      setForm(EMPTY_FORM);
      setAttempted(false);
      loadReports();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setSubmitError({
        message: apiErr?.message ?? "The report could not be submitted.",
        hint: apiErr?.hint,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openDetail = (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    communityReport(id)
      .then((payload) => setDetail(payload))
      .catch((err: unknown) => {
        setDetailError(err instanceof ApiError ? err.message : "Report details could not be loaded.");
      })
      .finally(() => setDetailLoading(false));
  };

  useEffect(() => {
    if (!detail && !detailLoading) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, detailLoading]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reports.filter((report) => (term ? report.location_name.toLowerCase().includes(term) : true));
  }, [reports, search]);

  // Show a field's error once the user has been there (value present) or after
  // a submit attempt. Empty untouched fields only gate the disabled button.
  const errorFor = (key: keyof FormState | "image") => {
    const message = errors[key];
    if (!message) return undefined;
    if (attempted) return message;
    if (key === "image") return image ? message : undefined;
    const value = form[key];
    return value.length > 0 ? message : undefined;
  };

  return (
    <div>
      <PageHeader
        index="05"
        kicker="Community reporting"
        title="Report what you see. Feed what we detect."
        description="Citizen observations are first-class data: every submission is validated, stored with a status timeline, and correlated with hotspots so the platform learns from the field."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <MapPin size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">{reports.length} reports in the list</span>
          </div>
        }
      />

      <div className="mx-auto grid max-w-[1560px] gap-6 px-5 py-8 md:px-8 lg:grid-cols-[440px_1fr]">
        {/* ── Submission form ────────────────────────────────── */}
        <aside>
          <Reveal className="panel p-6">
            <div className="flex items-center justify-between">
              <p className="mono text-[9px] text-signal/70">file a report</p>
              <span className="mono text-[8px] text-mist/40">multipart · optional image</span>
            </div>

            <form onSubmit={submit} noValidate>
              <label className="mono mt-5 block text-[8px] text-mist/45" htmlFor="report-location">
                location name *
              </label>
              <input
                id="report-location"
                list="location-suggestions"
                value={form.location_name}
                onChange={(event) => setField("location_name", event.target.value)}
                placeholder="River basin, town, landmark…"
                maxLength={160}
                aria-invalid={Boolean(errorFor("location_name"))}
                className="field mt-2"
              />
              <datalist id="location-suggestions">
                {places.map((place) => (
                  <option key={place.id} value={place.name} />
                ))}
              </datalist>
              {errorFor("location_name") && <FieldError message={errorFor("location_name")!} />}

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="report-lat">
                    latitude (optional)
                  </label>
                  <input
                    id="report-lat"
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    value={form.lat}
                    onChange={(event) => setField("lat", event.target.value)}
                    placeholder="—"
                    aria-invalid={Boolean(errorFor("lat"))}
                    className="field mt-2"
                  />
                  {errorFor("lat") && <FieldError message={errorFor("lat")!} />}
                </div>
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="report-lon">
                    longitude (optional)
                  </label>
                  <input
                    id="report-lon"
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    value={form.lon}
                    onChange={(event) => setField("lon", event.target.value)}
                    placeholder="—"
                    aria-invalid={Boolean(errorFor("lon"))}
                    className="field mt-2"
                  />
                  {errorFor("lon") && <FieldError message={errorFor("lon")!} />}
                </div>
              </div>
              <p className="mono mt-2 text-[8px] text-mist/35">leave blank if you only know the place name</p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="report-category">
                    category *
                  </label>
                  <select
                    id="report-category"
                    value={form.category}
                    onChange={(event) => setField("category", event.target.value)}
                    aria-invalid={Boolean(errorFor("category"))}
                    className="field mt-2"
                  >
                    <option value="">select…</option>
                    {POLLUTION_CATEGORIES.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  {errorFor("category") && <FieldError message={errorFor("category")!} />}
                </div>
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="report-severity">
                    severity *
                  </label>
                  <select
                    id="report-severity"
                    value={form.severity}
                    onChange={(event) => setField("severity", event.target.value)}
                    aria-invalid={Boolean(errorFor("severity"))}
                    className="field mt-2"
                  >
                    <option value="">select…</option>
                    {SEVERITIES.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                  {errorFor("severity") && <FieldError message={errorFor("severity")!} />}
                </div>
              </div>

              <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="report-description">
                description * — {form.description.length} / 2000
              </label>
              <textarea
                id="report-description"
                value={form.description}
                onChange={(event) => setField("description", event.target.value.slice(0, 2000))}
                rows={5}
                placeholder="What did you observe? Colour, smell, dead fish, timing… (10–2000 characters)"
                aria-invalid={Boolean(errorFor("description"))}
                className="field mt-2 resize-none"
              />
              {errorFor("description") && <FieldError message={errorFor("description")!} />}

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="reporter-name">
                    reporter name (optional)
                  </label>
                  <input
                    id="reporter-name"
                    value={form.reporter_name}
                    onChange={(event) => setField("reporter_name", event.target.value)}
                    maxLength={80}
                    placeholder="anonymous"
                    aria-invalid={Boolean(errorFor("reporter_name"))}
                    className="field mt-2"
                  />
                  {errorFor("reporter_name") && <FieldError message={errorFor("reporter_name")!} />}
                </div>
                <div>
                  <label className="mono block text-[8px] text-mist/45" htmlFor="report-email">
                    contact email (optional)
                  </label>
                  <input
                    id="report-email"
                    type="email"
                    value={form.contact_email}
                    onChange={(event) => setField("contact_email", event.target.value)}
                    placeholder="you@example.org"
                    aria-invalid={Boolean(errorFor("contact_email"))}
                    className="field mt-2"
                  />
                  {errorFor("contact_email") && <FieldError message={errorFor("contact_email")!} />}
                </div>
              </div>

              <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="report-image">
                photo evidence (optional)
              </label>
              <input
                id="report-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => onImageChange(event.target.files?.[0] ?? null)}
                aria-invalid={Boolean(errorFor("image"))}
                className="mt-2 block w-full text-xs text-mist/60 file:mr-3 file:border file:border-mist/25 file:bg-abyss file:px-3 file:py-2 file:font-mono file:text-[9px] file:uppercase file:tracking-widest file:text-paper"
              />
              {errorFor("image") && <FieldError message={errorFor("image")!} />}
              {imagePreview && (
                <div className="mt-3 flex items-center gap-3 border border-mist/12 bg-abyss/50 p-3">
                  <img src={imagePreview} alt="Selected upload preview" className="h-16 w-16 object-cover" />
                  <div className="min-w-0">
                    <p className="truncate text-xs text-paper/85">{image?.name}</p>
                    <p className="mono mt-1 text-[8px] text-mist/45">
                      {image ? `${(image.size / (1024 * 1024)).toFixed(2)} MB` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onImageChange(null)}
                    className="mono ml-auto text-[9px] text-mist/50 hover:text-alert"
                    aria-label="Remove selected image"
                  >
                    remove
                  </button>
                </div>
              )}

              <button type="submit" disabled={!isValid || submitting} className="btn btn-primary mt-6 w-full">
                {submitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> submitting report
                  </>
                ) : (
                  <>
                    <Send size={14} /> submit community report
                  </>
                )}
              </button>
              {!isValid && (
                <p className="mono mt-3 text-[8px] leading-relaxed text-mist/45">
                  {attempted ? "fix the highlighted fields to submit" : "fields marked * are required"}
                </p>
              )}
            </form>
          </Reveal>

          {submitError && <div className="mt-4"><ErrorPanel message={submitError.message} hint={submitError.hint} /></div>}

          {created && (
            <div className="mt-4 border border-pulse/30 bg-pulse/[0.05] p-5">
              <p className="mono text-[8px] text-pulse">report accepted</p>
              <p className="mt-2 font-display text-lg text-paper">
                #{created.id} · status {STATUS_LABEL[created.status] ?? created.status}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-mist/65">
                Stored as <span className="font-mono text-paper">{created.location_name}</span> ·{" "}
                {created.category} · {created.severity}. A reviewer moves it through the status
                timeline.
              </p>
              <button
                type="button"
                onClick={() => openDetail(created.id)}
                className="btn btn-ghost mt-4 !py-2 !px-4 !text-[9px]"
              >
                view status timeline
              </button>
            </div>
          )}
        </aside>

        {/* ── Reports list ───────────────────────────────────── */}
        <section className="space-y-4">
          <div className="panel flex flex-wrap items-end gap-4 p-4">
            <label className="flex flex-col gap-1.5">
              <span className="mono text-[8px] text-mist/45">status</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="field !w-auto !py-2 !text-xs"
              >
                <option value="">all</option>
                {STATUS_FILTERS.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono text-[8px] text-mist/45">category</span>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="field !w-auto !py-2 !text-xs"
              >
                <option value="">all</option>
                {POLLUTION_CATEGORIES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-1 flex-col gap-1.5">
              <span className="mono text-[8px] text-mist/45">search by location</span>
              <span className="relative">
                <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-mist/40" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="e.g. delta"
                  className="field !pl-8"
                />
              </span>
            </label>
          </div>

          {loading && (
            <LoadingPanel title="Loading community reports" steps={["querying report store", "applying filters"]} />
          )}

          {listError && !loading && (
            <ErrorPanel message={listError.message} hint={listError.hint} onRetry={loadReports} />
          )}

          {!loading && !listError && filtered.length === 0 && (
            <EmptyPanel
              title="No reports match"
              body={
                reports.length === 0
                  ? "Nothing has been reported yet. File the first report from the form."
                  : "No report matches the current status, category and search filters."
              }
              action={
                reports.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("");
                      setCategoryFilter("");
                      setSearch("");
                    }}
                    className="btn btn-ghost !py-2 !px-4 !text-[10px]"
                  >
                    clear filters
                  </button>
                ) : undefined
              }
            />
          )}

          {!loading && !listError && filtered.length > 0 && (
            <ul className="grid gap-4 md:grid-cols-2">
              {filtered.map((report) => (
                <li key={report.id} className="panel flex flex-col p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="mono border px-2 py-1 text-[7px]"
                      style={{ color: severityColor(report.severity), borderColor: `${severityColor(report.severity)}55` }}
                    >
                      {report.severity}
                    </span>
                    <span className="mono border border-mist/25 px-2 py-1 text-[7px] text-mist/60">
                      {report.category.replace(/_/g, " ")}
                    </span>
                    <span
                      className="mono border px-2 py-1 text-[7px]"
                      style={{
                        color: report.status === "resolved" ? "#d5f45b" : report.status === "in_review" ? "#38ddf2" : "#ffb454",
                        borderColor:
                          report.status === "resolved" ? "#d5f45b55" : report.status === "in_review" ? "#38ddf255" : "#ffb45455",
                      }}
                    >
                      {STATUS_LABEL[report.status] ?? report.status}
                    </span>
                    <span className="mono ml-auto text-[8px] text-mist/40">#{report.id}</span>
                  </div>

                  <p className="mt-3 font-display text-base text-paper">{report.location_name}</p>
                  <p className="mt-2 line-clamp-4 flex-1 text-sm leading-relaxed text-mist/65">{report.description}</p>

                  {report.image_url && (
                    <img
                      src={report.image_url}
                      alt={`Photo evidence for report ${report.id}`}
                      loading="lazy"
                      className="mt-3 h-32 w-full border border-mist/12 object-cover"
                    />
                  )}

                  <div className="mt-4 flex items-center justify-between border-t border-mist/[0.07] pt-3">
                    <span className="mono text-[8px] text-mist/45">
                      {report.reporter_name ?? "anonymous"} · {shortDate(report.created_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetail(report.id)}
                      className="mono text-[9px] text-signal hover:text-pulse"
                    >
                      timeline →
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="mono text-[8px] leading-relaxed text-mist/40">
            Sample &amp; simulated data — reports shown here come from a synthetic demonstration
            dataset as well as live submissions.
          </p>
        </section>
      </div>

      {/* ── Detail modal ─────────────────────────────────────── */}
      {(detail || detailLoading || detailError) && (
        <div
          className="fixed inset-0 z-[65] grid place-items-center bg-abyss/90 p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Report detail"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDetail(null);
          }}
        >
          <div className="panel max-h-[85vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="mono text-[9px] text-signal/70">report detail</p>
                <p className="mt-1.5 font-display text-xl text-paper">
                  {detail ? `#${detail.id} · ${detail.location_name}` : "loading…"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="grid h-8 w-8 place-items-center border border-mist/20 text-mist/60 hover:text-paper"
                aria-label="Close report detail"
              >
                <X size={14} />
              </button>
            </div>

            {detailLoading && (
              <p className="mono mt-6 flex items-center gap-2 text-[9px] text-mist/50">
                <Loader2 size={12} className="animate-spin" /> fetching status timeline…
              </p>
            )}
            {detailError && <div className="mt-5"><ErrorPanel message={detailError} /></div>}

            {detail && (
              <>
                <div className="mt-5 flex flex-wrap gap-2">
                  <span
                    className="mono border px-2 py-1 text-[7px]"
                    style={{ color: severityColor(detail.severity), borderColor: `${severityColor(detail.severity)}55` }}
                  >
                    {detail.severity}
                  </span>
                  <span className="mono border border-mist/25 px-2 py-1 text-[7px] text-mist/60">
                    {detail.category.replace(/_/g, " ")}
                  </span>
                  <span className="mono border border-signal/40 px-2 py-1 text-[7px] text-signal">
                    {STATUS_LABEL[detail.status] ?? detail.status}
                  </span>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-mist/70">{detail.description}</p>

                <dl className="mt-4 space-y-2 border-t border-mist/10 pt-4">
                  {[
                    ["coordinates", detail.lat !== null && detail.lon !== null ? `${detail.lat.toFixed(4)}, ${detail.lon.toFixed(4)}` : "not supplied"],
                    ["reporter", detail.reporter_name ?? "anonymous"],
                    ["created", shortDate(detail.created_at)],
                    ["updated", shortDate(detail.updated_at)],
                    ["linked hotspot", detail.related_hotspot ? `#${detail.related_hotspot.id} · ${detail.related_hotspot.name}` : "none"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-4">
                      <dt className="mono text-[8px] text-mist/45">{label}</dt>
                      <dd className="font-mono text-[10px] text-paper/85">{value}</dd>
                    </div>
                  ))}
                </dl>

                <p className="mono mt-5 text-[9px] text-signal/70">status timeline</p>
                <ol className="mt-3 space-y-3 border-l border-mist/20 pl-4">
                  {detail.status_timeline.map((entry, index) => (
                    <li key={`${entry.status}-${index}`} className="relative">
                      <span
                        className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full"
                        style={{ background: severityColor(entry.status === "resolved" ? "low" : entry.status === "in_review" ? "moderate" : "high") }}
                      />
                      <p className="mono text-[9px] text-paper/85">
                        {STATUS_LABEL[entry.status] ?? entry.status} · {shortDate(entry.changed_at)}
                      </p>
                      {entry.note && <p className="mt-1 text-xs text-mist/60">{entry.note}</p>}
                    </li>
                  ))}
                  {detail.status_timeline.length === 0 && (
                    <li className="text-xs text-mist/50">No status changes recorded.</li>
                  )}
                </ol>

                {detail.image_url && (
                  <img
                    src={detail.image_url}
                    alt={`Photo evidence for report ${detail.id}`}
                    className="mt-5 max-h-64 w-full border border-mist/12 object-contain"
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FieldError({ message }: { message: string }) {
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-alert" role="alert">
      <TriangleAlert size={10} className="shrink-0" aria-hidden />
      {message}
    </p>
  );
}
