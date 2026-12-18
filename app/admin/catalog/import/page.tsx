"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import Alert from "@/components/ui/alert";
import Badge from "@/components/ui/badge";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type ImportIssue =
  | string
  | {
      field?: string;
      code?: string;
      message?: string;
      fields?: string[];
    };

type DuplicateCandidate = {
  restaurantId: string;
  name: string;
  address: string | null;
  reason: string;
};

type ImportRow = {
  rowNumber: number;
  status: string;
  values: Record<string, unknown>;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  candidates?: DuplicateCandidate[];
  suggestedAction?: "update" | "skip" | null;
  [key: string]: unknown;
};

type Preview = {
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
    warningRows: number;
  };
  rows: ImportRow[];
  warnings: ImportIssue[];
  columns: {
    required: string[];
    optional: string[];
  };
};

type ImportResultRow = {
  rowNumber: number;
  status: string;
  errors?: ImportIssue[];
  message?: string;
  restaurantAction?: string;
  productAction?: string;
  restaurantId?: string;
  candidates?: DuplicateCandidate[];
  [key: string]: unknown;
};

type Result = {
  summary: Record<string, number>;
  results: ImportResultRow[];
};

const steps = [
  "Template",
  "Upload",
  "Preview",
  "Duplicates",
  "Import mode",
  "Results",
];

const STATUS_LABELS: Record<string, string> = {
  valid: "Valid",
  invalid: "Invalid",
  duplicate: "Duplicate",
  created: "Created",
  updated: "Updated",
  skipped_invalid: "Skipped · Invalid",
  skipped_duplicate_product: "Skipped · Duplicate product",
  skipped_duplicate_unresolved: "Skipped · Duplicate unresolved",
  skipped_duplicate: "Skipped · Duplicate restaurant",
  not_processed: "Not processed",
};

function issueMessage(issue: ImportIssue) {
  if (typeof issue === "string") {
    return issue;
  }

  const message = issue.message ?? issue.code ?? "Validation issue";
  return issue.fields?.length
    ? `${message}: ${issue.fields.join(", ")}`
    : message;
}

function textValue(value: unknown) {
  if (value === null || value === undefined) {
    return "—";
  }

  const text = String(value).trim();
  return text || "—";
}

function formatPrice(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const numeric =
    typeof value === "number"
      ? value
      : Number(String(value).replace(/[^\d.-]/g, ""));

  if (!Number.isFinite(numeric)) {
    return textValue(value);
  }

  return `Rp${numeric.toLocaleString("id-ID")}`;
}

function formatCount(value: number) {
  return Number.isFinite(value) ? value.toLocaleString("en-US") : "0";
}

function statusLabel(status: string) {
  return (
    STATUS_LABELS[status] ??
    status
      .replaceAll("_", " ")
      .replace(/\b\w/g, (character) => character.toUpperCase())
  );
}

function statusVariant(status: string): "accent" | "neutral" | "dark" {
  if (["valid", "created", "updated"].includes(status)) {
    return "accent";
  }

  if (["invalid", "skipped_invalid"].includes(status)) {
    return "dark";
  }

  return "neutral";
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant={statusVariant(status)}>{statusLabel(status)}</Badge>;
}

function PreviewTable({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="mt-4 max-h-96 overflow-auto rounded-xl border border-bite-border">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="sticky top-0 z-10 bg-bite-surface text-xs uppercase tracking-wide text-bite-muted">
          <tr>
            {["Row", "Restaurant", "Product", "Platforms", "Status", "Validation"].map(
              (head) => (
                <th
                  key={head}
                  className="whitespace-nowrap px-3 py-2.5 font-semibold"
                >
                  {head}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const restaurant = textValue(row.values.restaurant_name);
            const address = textValue(row.values.restaurant_address);
            const product = textValue(row.values.product_name);
            const category = textValue(row.values.category_name);
            const validation =
              [...row.errors, ...row.warnings].map(issueMessage).join(" · ") ||
              "—";

            return (
              <tr
                key={row.rowNumber}
                className="border-t border-bite-border/70 align-top"
              >
                <td className="whitespace-nowrap px-3 py-3 font-medium">
                  {row.rowNumber}
                </td>
                <td className="px-3 py-3">
                  <p className="font-semibold text-bite-ink">{restaurant}</p>
                  {address !== "—" && (
                    <p className="mt-0.5 text-xs text-bite-muted">{address}</p>
                  )}
                </td>
                <td className="px-3 py-3">
                  <p className="font-semibold text-bite-ink">{product}</p>
                  {category !== "—" && (
                    <p className="mt-0.5 text-xs text-bite-muted">{category}</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs">
                  <p>
                    <span className="text-bite-muted">GoFood</span>{" "}
                    <span className="font-semibold">
                      {formatPrice(row.values.gofood_price)}
                    </span>
                  </p>
                  <p className="mt-1">
                    <span className="text-bite-muted">GrabFood</span>{" "}
                    <span className="font-semibold">
                      {formatPrice(row.values.grabfood_price)}
                    </span>
                  </p>
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={row.status} />
                </td>
                <td className="max-w-72 px-3 py-3 text-xs leading-5 text-bite-muted">
                  {validation}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function actionLabel(action: string) {
  if (action === "create") {
    return "created";
  }

  if (action === "update") {
    return "updated";
  }

  return action;
}

function resultDetail(result?: ImportResultRow) {
  if (!result) {
    return "This row was not processed.";
  }

  if (result.errors?.length) {
    return result.errors.map(issueMessage).join(" · ");
  }

  if (result.message) {
    return result.message;
  }

  const actions: string[] = [];

  if (result.restaurantAction) {
    actions.push(`Restaurant ${actionLabel(result.restaurantAction)}`);
  }

  if (result.productAction) {
    actions.push(`Product ${actionLabel(result.productAction)}`);
  }

  if (actions.length > 0) {
    return actions.join(" · ");
  }

  if (result.status === "skipped_duplicate") {
    return "Duplicate restaurant skipped.";
  }

  return "—";
}

function ResultsTable({
  rows,
}: {
  rows: Array<{ row: ImportRow; result?: ImportResultRow }>;
}) {
  return (
    <div className="mt-3 max-h-96 overflow-auto rounded-xl border border-bite-border">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="sticky top-0 z-10 bg-bite-surface text-xs uppercase tracking-wide text-bite-muted">
          <tr>
            {["Row", "Restaurant", "Product", "Platforms", "Status", "Details"].map(
              (head) => (
                <th
                  key={head}
                  className="whitespace-nowrap px-3 py-2.5 font-semibold"
                >
                  {head}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ row, result }) => {
            const restaurant = textValue(row.values.restaurant_name);
            const address = textValue(row.values.restaurant_address);
            const product = textValue(row.values.product_name);
            const category = textValue(row.values.category_name);
            const status = result?.status ?? "not_processed";

            return (
              <tr
                key={row.rowNumber}
                className="border-t border-bite-border/70 align-top"
              >
                <td className="whitespace-nowrap px-3 py-3 font-medium">
                  {row.rowNumber}
                </td>
                <td className="px-3 py-3">
                  <p className="font-semibold text-bite-ink">{restaurant}</p>
                  {address !== "—" && (
                    <p className="mt-0.5 text-xs text-bite-muted">{address}</p>
                  )}
                </td>
                <td className="px-3 py-3">
                  <p className="font-semibold text-bite-ink">{product}</p>
                  {category !== "—" && (
                    <p className="mt-0.5 text-xs text-bite-muted">{category}</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs">
                  <p>
                    <span className="text-bite-muted">GoFood</span>{" "}
                    <span className="font-semibold">
                      {formatPrice(row.values.gofood_price)}
                    </span>
                  </p>
                  <p className="mt-1">
                    <span className="text-bite-muted">GrabFood</span>{" "}
                    <span className="font-semibold">
                      {formatPrice(row.values.grabfood_price)}
                    </span>
                  </p>
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={status} />
                </td>
                <td className="max-w-72 px-3 py-3 text-xs leading-5 text-bite-muted">
                  {resultDetail(result)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function summaryCards(result: Result) {
  const { summary } = result;
  const count = (key: string) => {
    const value = Number(summary[key] ?? 0);
    return Number.isFinite(value) ? value : 0;
  };
  const processedRows =
    summary.processedRows === undefined
      ? result.results.length
      : count("processedRows");
  const restaurantTotal =
    count("createdRestaurants") + count("updatedRestaurants");
  const productTotal = count("createdProducts") + count("updatedProducts");
  const offerTotal = count("createdOffers") + count("updatedOffers");

  return [
    {
      label: "Rows processed",
      value: formatCount(processedRows),
      detail: "Rows handled in this import",
    },
    {
      label: "Restaurants",
      value: formatCount(restaurantTotal),
      detail: `${formatCount(count("createdRestaurants"))} new · ${formatCount(count("updatedRestaurants"))} updated`,
    },
    {
      label: "Categories",
      value: formatCount(count("createdCategories")),
      detail: "New categories",
    },
    {
      label: "Products",
      value: formatCount(productTotal),
      detail: `${formatCount(count("createdProducts"))} new · ${formatCount(count("updatedProducts"))} updated`,
    },
    {
      label: "Offers",
      value: formatCount(offerTotal),
      detail: `${formatCount(count("createdOffers"))} new · ${formatCount(count("updatedOffers"))} updated`,
    },
    {
      label: "Price & availability",
      value: `${formatCount(count("priceRecords"))} / ${formatCount(count("availabilityRecords"))}`,
      detail: "Price / availability records",
    },
  ];
}

export default function ImportWizard() {
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [duplicateActions, setDuplicateActions] = useState<
    Record<string, "update" | "skip">
  >({});
  const [mode, setMode] = useState<"valid_only" | "all_or_nothing">(
    "valid_only",
  );
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const duplicates = useMemo(
    () => preview?.rows.filter((row) => row.status === "duplicate") ?? [],
    [preview],
  );

  const importedRows = useMemo(() => {
    if (!preview || !result) {
      return [];
    }

    const resultByRow = new Map(
      result.results.map((item) => [item.rowNumber, item]),
    );

    return preview.rows.map((row) => ({
      row,
      result: resultByRow.get(row.rowNumber),
    }));
  }, [preview, result]);

  async function download(path: string, name: string) {
    const response = await fetch(path, { credentials: "same-origin" });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error?.message ?? "Download failed.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function template() {
    setBusy(true);
    setError("");

    try {
      await download(
        `/api/admin/catalog/import/template?format=${format}`,
        `bite-n-byte-catalog-template.${format}`,
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Template download failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function upload(candidate?: File) {
    if (!candidate) {
      return;
    }

    setError("");
    const extension = candidate.name.split(".").pop()?.toLowerCase();

    if (!["csv", "xlsx"].includes(extension ?? "")) {
      setError("Choose a CSV or XLSX file.");
      return;
    }

    if (candidate.size > 5 * 1024 * 1024) {
      setError("The file exceeds the 5 MB limit.");
      return;
    }

    setBusy(true);

    try {
      const body = new FormData();
      body.set("file", candidate);
      const data = await apiRequest<Preview>(
        "/api/admin/catalog/import/preview",
        { method: "POST", body },
      );
      setFile(candidate);
      setPreview(data);
      setDuplicateActions(
        Object.fromEntries(
          data.rows
            .filter((row) => row.status === "duplicate")
            .map((row) => [
              String(row.rowNumber),
              row.suggestedAction ?? "skip",
            ]),
        ),
      );
      setStep(2);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "File validation failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const data = await apiRequest<Result>(
        "/api/admin/catalog/import/commit",
        {
          method: "POST",
          body: JSON.stringify({ rows: preview.rows, mode, duplicateActions }),
        },
      );
      setResult(data);
      setStep(5);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Import failed. No successful result is assumed.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function errorReport() {
    if (!preview) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/admin/catalog/import/error-report", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: preview.rows, format }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error?.message ?? "The error report could not be created.",
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `bite-n-byte-import-errors.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The error report could not be created.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-bite-ink">
          Catalog import
        </h1>
      </div>

      <nav
        aria-label="Import steps"
        className="grid grid-cols-3 gap-2 sm:grid-cols-6"
      >
        {steps.map((name, index) => (
          <div
            key={name}
            className={`rounded-xl px-2 py-3 text-center text-xs font-bold sm:text-sm ${
              step === index
                ? "bg-bite-ink text-white"
                : step > index
                  ? "bg-bite-green-soft text-bite-green"
                  : "border border-bite-border bg-white text-bite-muted"
            }`}
          >
            <span className="block text-[10px] opacity-70">
              STEP {index + 1}
            </span>
            {name}
          </div>
        ))}
      </nav>

      {error && <Alert variant="error">{error}</Alert>}

      {step === 0 && (
        <Card>
          <h2 className="text-xl font-bold">Download catalog template</h2>
          <p className="mt-2 text-sm text-bite-muted">
            Adjust the file format and columns to match the available template.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <select
              value={format}
              onChange={(event) =>
                setFormat(event.target.value as "csv" | "xlsx")
              }
              className="min-h-9 rounded-xl border px-3"
            >
              <option value="csv">CSV</option>
              <option value="xlsx">XLSX</option>
            </select>
            <button
              disabled={busy}
              onClick={() => void template()}
              className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-bite-tomato px-4 font-bold text-white disabled:opacity-50"
            >
              <Download size={16} />
              Download {format.toUpperCase()} template
            </button>
          </div>
          <p className="mt-4 text-xs text-bite-muted">
            Maximum 5 MB and 5,000 data rows. Required columns: restaurant_name,
            product_name.
          </p>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <h2 className="text-xl font-bold">Choose a catalog file</h2>
          <label className="mt-5 flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-bite-border bg-bite-surface p-6 text-center hover:border-bite-tomato">
            <Upload size={27} className="text-bite-tomato" />
            <span className="mt-3 font-bold">
              Drop a file here or click to choose
            </span>
            <span className="mt-1 text-sm text-bite-muted">
              CSV / XLSX · maximum 5 MB
            </span>
            <input
              type="file"
              accept=".csv,.xlsx"
              className="sr-only"
              disabled={busy}
              onChange={(event) => void upload(event.target.files?.[0])}
            />
          </label>
          {busy && (
            <p className="mt-3 text-sm">Uploading and validating…</p>
          )}
          {file && <p className="mt-3 text-sm">{file.name}</p>}
        </Card>
      )}

      {step === 2 && preview && (
        <Card>
          <h2 className="text-xl font-bold">Preview</h2>
          <p className="mt-1 text-sm text-bite-muted">
            {file?.name} · {formatCount(preview.summary.totalRows)} rows
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Valid", value: preview.summary.validRows },
              { label: "Invalid", value: preview.summary.invalidRows },
              { label: "Duplicates", value: preview.summary.duplicateRows },
              { label: "Warnings", value: preview.summary.warningRows },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-bite-surface p-3">
                <b className="block text-xl">
                  {formatCount(item.value)}
                </b>
                <span className="text-xs text-bite-muted">{item.label}</span>
              </div>
            ))}
          </div>

          {preview.warnings.length > 0 && (
            <Alert variant="info" className="mt-4">
              <p className="font-semibold">File warnings</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                {preview.warnings.map((warning, index) => (
                  <li key={index}>{issueMessage(warning)}</li>
                ))}
              </ul>
            </Alert>
          )}

          {preview.rows.length === 0 ? (
            <p className="mt-4 text-sm text-bite-muted">
              No rows to preview.
            </p>
          ) : (
            <PreviewTable rows={preview.rows} />
          )}
        </Card>
      )}

      {step === 3 && preview && (
        <Card>
          <h2 className="text-xl font-bold">Duplicate handling</h2>
          <p className="mt-2 text-sm text-bite-muted">
            Choose an action for each duplicate candidate.
          </p>
          {duplicates.length === 0 ? (
            <p className="mt-4 text-sm">No duplicate candidates.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {duplicates.map((row) => (
                <div key={row.rowNumber} className="rounded-xl border p-4">
                  <p className="font-semibold">
                    Row {row.rowNumber} ·{" "}
                    {textValue(row.values.restaurant_name)} /{" "}
                    {textValue(row.values.product_name)}
                  </p>
                  {row.candidates?.map((candidate) => (
                    <p
                      key={candidate.restaurantId}
                      className="mt-1 text-xs text-bite-muted"
                    >
                      Candidate: {candidate.name} ·{" "}
                      {candidate.address ?? "address unavailable"} ·{" "}
                      {candidate.reason}
                    </p>
                  ))}
                  <select
                    value={duplicateActions[String(row.rowNumber)] ?? "skip"}
                    onChange={(event) =>
                      setDuplicateActions((current) => ({
                        ...current,
                        [String(row.rowNumber)]: event.target.value as
                          | "update"
                          | "skip",
                      }))
                    }
                    className="mt-3 min-h-9 rounded-lg border px-3"
                  >
                    <option value="skip">Skip</option>
                    <option value="update">Update matching data</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {step === 4 && (
        <Card>
          <h2 className="text-xl font-bold">Import mode</h2>
          <div className="mt-4 space-y-3">
            {[
              ["valid_only", "Valid rows only"],
              ["all_or_nothing", "All or nothing"],
            ].map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-12 items-center gap-3 rounded-xl border px-4"
              >
                <input
                  type="radio"
                  name="mode"
                  checked={mode === value}
                  onChange={() => setMode(value as typeof mode)}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-4 text-sm text-bite-muted">
            Data will be imported using the selected mode. Import results will
            appear when processing is complete.
          </p>
        </Card>
      )}

      {step === 5 && result && (
        <Card>
          <div className="flex items-center gap-3">
            <CheckCircle2 className="shrink-0 text-bite-green" size={25} />
            <div>
              <h2 className="text-xl font-bold">Import results</h2>
              <p className="text-sm text-bite-muted">{file?.name}</p>
            </div>
          </div>

          <Alert variant="success" className="mt-4">
            Import completed. The table below shows the final status of each
            processed row.
          </Alert>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {summaryCards(result).map((item) => (
              <div key={item.label} className="rounded-xl bg-bite-surface p-3">
                <span className="block text-xs text-bite-muted">
                  {item.label}
                </span>
                <b className="mt-1 block text-xl text-bite-ink">
                  {item.value}
                </b>
                <span className="mt-1 block text-[11px] leading-4 text-bite-muted">
                  {item.detail}
                </span>
              </div>
            ))}
          </div>

          <h3 className="mt-5 text-sm font-bold text-bite-ink">
            Imported rows
          </h3>

          {importedRows.length === 0 ? (
            <p className="mt-3 text-sm text-bite-muted">
              No rows were processed.
            </p>
          ) : (
            <ResultsTable rows={importedRows} />
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            {preview?.rows.some((row) => row.status !== "valid") && (
              <button
                disabled={busy}
                onClick={() => void errorReport()}
                className="inline-flex min-h-9 items-center gap-2 rounded-xl border px-4 font-semibold"
              >
                <FileSpreadsheet size={16} />
                Download error report
              </button>
            )}
            <button
              onClick={() => {
                setFile(null);
                setPreview(null);
                setResult(null);
                setStep(0);
              }}
              className="min-h-9 rounded-xl bg-bite-tomato px-4 font-bold text-white"
            >
              Import another file
            </button>
          </div>
        </Card>
      )}

      <div className="flex justify-between">
        <button
          disabled={step === 0 || step === 1 || step === 5 || busy}
          onClick={() => setStep((value) => Math.max(0, value - 1))}
          className="min-h-9 rounded-xl border bg-white px-4 font-semibold disabled:opacity-40"
        >
          Back
        </button>
        {step === 0 ? (
          <button
            onClick={() => setStep(1)}
            className="min-h-9 rounded-xl bg-bite-tomato px-5 font-bold text-white"
          >
            Upload file
          </button>
        ) : step === 2 ? (
          <button
            onClick={() => setStep(3)}
            className="min-h-9 rounded-xl bg-bite-tomato px-5 font-bold text-white"
          >
            Continue
          </button>
        ) : step === 3 ? (
          <button
            onClick={() => setStep(4)}
            className="min-h-9 rounded-xl bg-bite-tomato px-5 font-bold text-white"
          >
            Continue
          </button>
        ) : step === 4 ? (
          <button
            disabled={busy}
            onClick={() => void commit()}
            className="min-h-9 rounded-xl bg-bite-tomato px-5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Importing…" : "Start import"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
