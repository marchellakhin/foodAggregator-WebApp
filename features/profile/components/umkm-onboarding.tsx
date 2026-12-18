"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChangeEvent, FormEvent } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Restaurant = {
  id: string;
  name: string;
  address: string | null;
};

type Form = {
  applicantFullName: string;
  applicantPhone: string;
  businessRelationship: string;
  socialMediaUrl: string;
  officialContact: string;
  additionalInformation: string;
  fieldKey: string;
  fieldLabel: string;
  currentValue: string;
  proposedValue: string;
  reason: string;
};

type CreatedSubmission = {
  id: string;
};

const empty: Form = {
  applicantFullName: "",
  applicantPhone: "",
  businessRelationship: "",
  socialMediaUrl: "",
  officialContact: "",
  additionalInformation: "",
  fieldKey: "",
  fieldLabel: "",
  currentValue: "",
  proposedValue: "",
  reason: "",
};

const ALLOWED_FILE_EXTENSIONS = new Set(["pdf", "jpg", "jpeg", "png"]);
const ALLOWED_FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

function fileIdentity(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }

  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateSelectedFile(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (!ALLOWED_FILE_EXTENSIONS.has(extension)) {
    return "Format lampiran harus PDF, JPG/JPEG, atau PNG.";
  }

  if (file.type && !ALLOWED_FILE_TYPES.has(file.type.toLowerCase())) {
    return "Tipe file lampiran tidak didukung.";
  }

  if (file.size <= 0) {
    return "File tidak boleh kosong.";
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "Ukuran setiap lampiran maksimal 5 MB.";
  }

  return null;
}

function RequirementIndicator({ required }: { required: boolean }) {
  return (
    <span
      className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
        required
          ? "bg-bite-tomato/10 text-bite-tomato"
          : "bg-bite-surface text-bite-muted"
      }`}
    >
      {required ? "Wajib" : "Opsional"}
    </span>
  );
}

export default function UmkmOnboarding() {
  const router = useRouter();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [mode, setMode] = useState<"claim" | "correction">("claim");
  const [restaurantId, setRestaurantId] = useState("");
  const [form, setForm] = useState(empty);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pendingSubmissionId, setPendingSubmissionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<{ items: Restaurant[] }>("/api/restaurants?page=1&pageSize=100")
      .then((data) => setRestaurants(data.items))
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "Restaurants could not be loaded.");
      });
  }, []);

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.target.files ?? []);
    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const file of incoming) {
      const validationMessage = validateSelectedFile(file);
      if (validationMessage) {
        rejected.push(`${file.name}: ${validationMessage}`);
      } else {
        accepted.push(file);
      }
    }

    setSelectedFiles((current) => {
      const existing = new Set(current.map(fileIdentity));
      const additions = accepted.filter((file) => !existing.has(fileIdentity(file)));
      return [...current, ...additions];
    });

    setError(rejected.length ? rejected.join(" ") : "");
    // Clear the native input so the same file can be selected again after a failed upload.
    event.target.value = "";
  }

  function removeFile(fileToRemove: File) {
    const identity = fileIdentity(fileToRemove);
    setSelectedFiles((current) => current.filter((file) => fileIdentity(file) !== identity));
  }

  async function uploadClaimFiles(submissionId: string, files: File[]) {
    const failed: File[] = [];
    const failures: string[] = [];

    for (const file of files) {
      const body = new FormData();
      body.set("file", file);

      try {
        await apiRequest(`/api/umkm/submissions/${submissionId}/attachments`, {
          method: "POST",
          body,
        });
      } catch (caught) {
        failed.push(file);
        const message = caught instanceof Error ? caught.message : "Upload gagal.";
        failures.push(`${file.name}: ${message}`);
      }
    }

    return { failed, failures };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (mode === "claim" && !pendingSubmissionId && selectedFiles.length === 0) {
      setError("Unggah minimal satu dokumen bukti kepemilikan atau kewenangan bisnis.");
      return;
    }

    setBusy(true);

    try {
      let submissionId = pendingSubmissionId;

      if (!submissionId) {
        const body = mode === "claim"
          ? {
              restaurantId,
              applicantFullName: form.applicantFullName.trim(),
              applicantPhone: form.applicantPhone.trim(),
              businessRelationship: form.businessRelationship.trim(),
              socialMediaUrl: form.socialMediaUrl.trim() || null,
              officialContact: form.officialContact.trim() || null,
              additionalInformation: form.additionalInformation.trim() || null,
            }
          : {
              restaurantId,
              items: [{
                fieldKey: form.fieldKey.trim(),
                fieldLabel: form.fieldLabel.trim(),
                currentValue: form.currentValue.trim() || null,
                proposedValue: form.proposedValue.trim(),
                reason: form.reason.trim(),
                sortOrder: 0,
              }],
              additionalInformation: form.additionalInformation.trim() || null,
            };

        const result = await apiRequest<CreatedSubmission>(`/api/umkm/submissions/${mode}`, {
          method: "POST",
          body: JSON.stringify(body),
        });

        submissionId = result.id;

        if (mode === "claim") {
          // Keep the created ID so a failed file upload can be retried without
          // creating a duplicate claim submission.
          setPendingSubmissionId(submissionId);
        }
      }

      if (mode === "claim") {
        const { failed, failures } = await uploadClaimFiles(submissionId, selectedFiles);
        setSelectedFiles(failed);

        if (failed.length > 0) {
          setError(
            `Pengajuan sudah dibuat, tetapi ${failed.length} lampiran belum berhasil diunggah. ` +
            `Periksa file lalu tekan "Retry attachment upload". ${failures.join(" ")}`
          );
          return;
        }

        setPendingSubmissionId("");
        setForm(empty);
        setRestaurantId("");
        setSelectedFiles([]);
        router.push(`/umkm/submissions/${submissionId}`);
        return;
      }

      router.push(`/umkm/submissions/${submissionId}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Submission could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  const claimFields: Array<[keyof Form, string, boolean]> = [
    ["applicantFullName", "Full name", true],
    ["applicantPhone", "Phone number", true],
    ["businessRelationship", "Business relationship", true],
    ["socialMediaUrl", "Social media URL", false],
    ["officialContact", "Official contact", false],
  ];

  const correctionFields: Array<[keyof Form, string, boolean]> = [
    ["currentValue", "Current value", false],
    ["proposedValue", "Proposed value", true],
    ["reason", "Reason for change", true],
  ];

  const correctionOptions = [
    { key: "name", label: "Restaurant name" },
    { key: "description", label: "Description" },
    { key: "address", label: "Address" },
    { key: "image_url", label: "Image URL" },
  ];

  const formLocked = Boolean(pendingSubmissionId);

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Business submission</h1>
        <p className="mt-2 text-sm text-bite-muted">
          Submit a restaurant ownership claim or request a catalog correction.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}


      <Card>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={formLocked || busy}
            onClick={() => {
              setMode("claim");
              setError("");
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 ${mode === "claim" ? "bg-bite-tomato text-white" : "border"}`}
          >
            Ownership claim
          </button>
          <button
            type="button"
            disabled={formLocked || busy}
            onClick={() => {
              setMode("correction");
              setSelectedFiles([]);
              setError("");
            }}
            className={`rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 ${mode === "correction" ? "bg-bite-tomato text-white" : "border"}`}
          >
            Catalog correction
          </button>
        </div>

        {pendingSubmissionId && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            Pengajuan sudah dibuat. Selesaikan upload lampiran yang tersisa di form ini. Data pengajuan dikunci agar tidak membuat claim duplikat.
          </p>
        )}

        <form onSubmit={submit} className="mt-5 space-y-3">
          <p className="rounded-lg bg-bite-surface px-3 py-2 text-xs text-bite-muted">
            Kolom bertanda <span className="font-bold text-bite-tomato">Wajib</span> harus diisi.
            Kolom bertanda <span className="font-bold">Opsional</span> boleh dikosongkan.
          </p>

          <label className="block text-sm font-semibold">
            Restaurant
            <RequirementIndicator required />
            <select
              required
              disabled={formLocked || busy}
              value={restaurantId}
              onChange={(event) => setRestaurantId(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border px-3 disabled:bg-bite-surface"
            >
              <option value="">Select restaurant</option>
              {restaurants.map((restaurant) => (
                <option key={restaurant.id} value={restaurant.id}>
                  {restaurant.name}{restaurant.address ? ` · ${restaurant.address}` : ""}
                </option>
              ))}
            </select>
          </label>

          {mode === "correction" && (
            <label className="block text-sm font-semibold">
              Field to correct
              <RequirementIndicator required />
              <select
                required
                disabled={formLocked || busy}
                value={form.fieldKey}
                onChange={(event) => {
                  const selected = correctionOptions.find(
                    (option) => option.key === event.target.value
                  );

                  set("fieldKey", selected?.key ?? "");
                  set("fieldLabel", selected?.label ?? "");
                }}
                className="mt-1 min-h-11 w-full rounded-xl border px-3 disabled:bg-bite-surface"
              >
                <option value="">Select field</option>
                {correctionOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          
          {(mode === "claim" ? claimFields : correctionFields).map(([key, label, required]) => (
            <label key={key} className="block text-sm font-semibold">
              {label}
              <RequirementIndicator required={required} />
              <input
                required={required}
                disabled={formLocked || busy}
                value={form[key]}
                onChange={(event) => set(key, event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border px-3 disabled:bg-bite-surface"
              />
            </label>
          ))}

          <label className="block text-sm font-semibold">
            Additional information
            <RequirementIndicator required={false} />
            <textarea
              disabled={formLocked || busy}
              value={form.additionalInformation}
              onChange={(event) => set("additionalInformation", event.target.value)}
              className="mt-1 min-h-20 w-full rounded-xl border p-3 disabled:bg-bite-surface"
            />
          </label>

          {mode === "claim" && (
            <div className="rounded-xl border border-dashed border-bite-border p-4">
              <div>
                <p className="text-sm font-semibold">
                  Proof of business ownership / authority
                  <RequirementIndicator required />
                </p>
                <p className="mt-1 text-xs leading-5 text-bite-muted">
                  Unggah minimal satu dokumen bukti. Format PDF, JPG/JPEG, atau PNG; maksimal 5 MB per file.
                </p>
              </div>

              <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-bite-border px-4 py-2 text-sm font-bold text-bite-tomato hover:bg-bite-surface has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                {formLocked ? "Add remaining proof files" : "Choose proof files"}
                <input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  disabled={busy}
                  onChange={addFiles}
                  className="sr-only"
                />
              </label>

              {selectedFiles.length > 0 && (
                <ul className="mt-3 divide-y divide-bite-border/70">
                  {selectedFiles.map((file) => (
                    <li key={fileIdentity(file)} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="break-all text-sm font-medium">{file.name}</p>
                        <p className="text-xs text-bite-muted">{formatFileSize(file.size)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeFile(file)}
                        className="shrink-0 text-xs font-semibold text-bite-tomato disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !restaurants.length || (mode === "claim" && selectedFiles.length === 0)}
            className="min-h-11 rounded-xl bg-bite-tomato px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy
              ? pendingSubmissionId ? "Uploading attachments…" : "Submitting…"
              : pendingSubmissionId
                ? "Retry attachment upload"
                : "Submit"}
          </button>
        </form>
      </Card>
    </section>
  );
}
