"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  ExtractedInvoice,
  LineItem,
  StoredInvoice,
  VerificationResult,
} from "@/lib/invoice-schema";
import { SAMPLE_SCENARIOS, type SampleScenario } from "@/lib/sample-scenarios";

interface InvoiceWorkbenchProps {
  initialInvoices: StoredInvoice[];
}

export default function InvoiceWorkbench({
  initialInvoices,
}: InvoiceWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<"review" | "ledger">("review");
  const [ledger, setLedger] = useState<StoredInvoice[]>(initialInvoices);

  const [fileName, setFileName] = useState<string | null>(null);
  const [fileHash, setFileHash] = useState<string | undefined>(undefined);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [invoice, setInvoice] = useState<ExtractedInvoice | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(
    null
  );

  const [isExtracting, setIsExtracting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [overrideDuplicate, setOverrideDuplicate] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void fetch("/api/invoices")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.invoices) setLedger(data.invoices);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const flaggedFields = useMemo(() => {
    const map = new Map<string, "blocker" | "warning">();
    if (!verification || !invoice) return map;
    for (const f of invoice.uncertain_fields) {
      map.set(f, "warning");
    }
    for (const flag of verification.flags) {
      if (flag.field) {
        const existing = map.get(flag.field);
        if (existing !== "blocker") {
          map.set(
            flag.field,
            flag.severity === "blocker" ? "blocker" : "warning"
          );
        }
      }
    }
    return map;
  }, [verification, invoice]);

  function fieldInputClass(fieldName: string, extra = ""): string {
    const severity = flaggedFields.get(fieldName);
    const base =
      "mt-1 w-full rounded-md border px-2.5 py-1.5 text-sm transition-colors focus:outline-none focus:ring-1";
    if (severity === "blocker") {
      return `${base} border-red-400 bg-red-50/40 text-red-950 focus:border-red-600 focus:ring-red-600 ${extra}`;
    }
    if (severity === "warning") {
      return `${base} border-amber-400 bg-amber-50/40 text-amber-950 focus:border-amber-600 focus:ring-amber-600 ${extra}`;
    }
    return `${base} border-neutral-300 bg-white text-neutral-900 focus:border-neutral-900 focus:ring-neutral-900 ${extra}`;
  }

  async function runLiveVerification(
    nextInvoice: ExtractedInvoice,
    hash?: string
  ) {
    setIsVerifying(true);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice: nextInvoice, file_hash: hash }),
      });
      if (res.ok) {
        const data = await res.json();
        setVerification(data.verification);
      }
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleFileUpload(file: File) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setOverrideDuplicate(false);

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setPreviewMime(file.type);
    setFileName(file.name);

    setIsExtracting(true);
    setInvoice(null);
    setVerification(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/extract", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Failed to extract invoice.");
        return;
      }

      setFileHash(data.file_hash);
      setInvoice(data.extracted);
      setVerification(data.verification);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unexpected upload error."
      );
    } finally {
      setIsExtracting(false);
    }
  }

  async function loadSampleScenario(scenario: SampleScenario) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setOverrideDuplicate(false);

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewMime(null);
    setFileName(scenario.fileName);
    setFileHash(undefined);

    const cloned: ExtractedInvoice = JSON.parse(
      JSON.stringify(scenario.invoice)
    );
    setInvoice(cloned);
    await runLiveVerification(cloned);
  }

  function updateField<K extends keyof ExtractedInvoice>(
    key: K,
    value: ExtractedInvoice[K]
  ) {
    if (!invoice) return;
    const updated = { ...invoice, [key]: value };
    setInvoice(updated);
    void runLiveVerification(updated, fileHash);
  }

  function updateLineItem(
    index: number,
    key: keyof LineItem,
    value: string | number | null
  ) {
    if (!invoice) return;
    const nextItems = invoice.line_items.map((item, idx) =>
      idx === index ? { ...item, [key]: value } : item
    );
    const updated = { ...invoice, line_items: nextItems };
    setInvoice(updated);
    void runLiveVerification(updated, fileHash);
  }

  function addLineItem() {
    if (!invoice) return;
    const updated: ExtractedInvoice = {
      ...invoice,
      line_items: [
        ...invoice.line_items,
        { description: "New line item", quantity: 1, unit_price: 0, amount: 0 },
      ],
    };
    setInvoice(updated);
    void runLiveVerification(updated, fileHash);
  }

  function removeLineItem(index: number) {
    if (!invoice) return;
    const updated: ExtractedInvoice = {
      ...invoice,
      line_items: invoice.line_items.filter((_, idx) => idx !== index),
    };
    setInvoice(updated);
    void runLiveVerification(updated, fileHash);
  }

  async function handleApproveAndSave() {
    if (!invoice) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSaving(true);

    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice,
          file_name: fileName ?? "uploaded-invoice.pdf",
          file_hash: fileHash,
          approved_by: "Accounts Clerk",
          allow_duplicate_override: overrideDuplicate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not approve invoice.");
        if (data.verification) setVerification(data.verification);
        return;
      }

      setLedger(data.invoices);
      setSuccessMsg(
        `Recorded Invoice #${invoice.invoice_number ?? "N/A"} (${
          invoice.vendor_name ?? "Unknown Vendor"
        }) to the approved ledger.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save invoice."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteLedgerItem(id: string) {
    const res = await fetch(`/api/invoices?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setLedger(data.invoices);
      if (invoice) {
        void runLiveVerification(invoice, fileHash);
      }
    }
  }

  function exportJson() {
    if (!invoice) return;
    const blob = new Blob([JSON.stringify(invoice, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.invoice_number || "invoice"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!invoice) return;
    const header = [
      "Vendor",
      "Invoice Number",
      "Invoice Date",
      "Due Date",
      "PO Number",
      "Currency",
      "Subtotal",
      "Tax",
      "Total",
    ].join(",");
    const row = [
      `"${(invoice.vendor_name ?? "").replace(/"/g, '""')}"`,
      `"${(invoice.invoice_number ?? "").replace(/"/g, '""')}"`,
      invoice.invoice_date ?? "",
      invoice.due_date ?? "",
      `"${(invoice.po_number ?? "").replace(/"/g, '""')}"`,
      invoice.currency,
      invoice.subtotal ?? "",
      invoice.tax ?? "",
      invoice.total ?? "",
    ].join(",");
    const blob = new Blob([`${header}\n${row}\n`], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.invoice_number || "invoice"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const isBlockedDuplicate = verification?.status === "blocked_duplicate";

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {/* Clean Enterprise Top Bar */}
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <div className="py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-neutral-900">
                  CouncilPay Guard
                </span>
                <span className="rounded border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-600">
                  AP Verification
                </span>
              </div>
            </div>

            <nav className="flex items-center gap-6 self-stretch">
              <button
                type="button"
                onClick={() => setActiveTab("review")}
                className={`border-b-2 py-4 text-xs font-medium transition-colors ${
                  activeTab === "review"
                    ? "border-neutral-900 text-neutral-900"
                    : "border-transparent text-neutral-500 hover:text-neutral-800"
                }`}
              >
                Invoice Review
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("ledger")}
                className={`flex items-center gap-1.5 border-b-2 py-4 text-xs font-medium transition-colors ${
                  activeTab === "ledger"
                    ? "border-neutral-900 text-neutral-900"
                    : "border-transparent text-neutral-500 hover:text-neutral-800"
                }`}
              >
                Approved Ledger
                <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-700 tabular-nums">
                  {ledger.length}
                </span>
              </button>
            </nav>
          </div>

          <span className="hidden text-xs text-neutral-500 sm:inline">
            City Council Accounts Payable
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6">
        {activeTab === "ledger" ? (
          <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Approved Invoice Ledger
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  New uploads are checked against this ledger by file hash,
                  vendor + invoice number, and vendor + amount + date.
                </p>
              </div>
              <span className="text-xs font-medium text-neutral-500 tabular-nums">
                {ledger.length} records
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="px-5 py-3">Vendor</th>
                    <th className="px-5 py-3">Invoice #</th>
                    <th className="px-5 py-3">Invoice Date</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3">Approved</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-xs">
                  {ledger.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-neutral-50"
                    >
                      <td className="px-5 py-3.5 font-medium text-neutral-900">
                        {item.invoice.vendor_name ?? "Unknown"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-neutral-700">
                        {item.invoice.invoice_number ?? "N/A"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-neutral-600 tabular-nums">
                        {item.invoice.invoice_date ?? "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-medium text-neutral-900 tabular-nums">
                        {item.invoice.currency}{" "}
                        {item.invoice.total !== null
                          ? item.invoice.total.toFixed(2)
                          : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-neutral-500">
                        {item.approved_by} •{" "}
                        {new Date(item.approved_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteLedgerItem(item.id)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-700"
                          title="Remove from ledger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                  {ledger.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-10 text-center text-xs text-neutral-500"
                      >
                        No approved invoices recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Upload & Sample Bar */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void handleFileUpload(dropped);
                }}
                className={`lg:col-span-8 flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-dashed px-5 py-4 transition-colors ${
                  isDragging
                    ? "border-neutral-900 bg-neutral-100"
                    : "border-neutral-300 bg-white hover:border-neutral-400"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-700">
                    {isExtracting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-neutral-900">
                      {isExtracting
                        ? `Extracting "${fileName}"...`
                        : "Upload supplier invoice"}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Drag &amp; drop PDF, PNG, JPG, or WebP (max 10 MB)
                    </p>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) void handleFileUpload(selected);
                    e.target.value = "";
                  }}
                />
                <span className="shrink-0 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                  Browse file
                </span>
              </div>

              {/* Sample Scenarios */}
              <div className="lg:col-span-4 rounded-lg border border-neutral-200 bg-white px-4 py-3.5">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                  Sample Scenarios
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void loadSampleScenario(s)}
                      className="rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-100"
                      title={s.description}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="text-red-500 hover:text-red-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
                <span>{successMsg}</span>
                <button
                  type="button"
                  onClick={() => setSuccessMsg(null)}
                  className="text-emerald-600 hover:text-emerald-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Split-Screen Review Workspace */}
            {invoice && verification && (
              <div className="grid items-start gap-5 lg:grid-cols-12">
                {/* Left Pane: Sticky Document Preview */}
                <div className="lg:col-span-5 lg:sticky lg:top-6 flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white">
                  <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                      <span className="truncate text-xs font-medium text-neutral-700">
                        {fileName}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-neutral-500">
                      OCR confidence: {invoice.overall_confidence}
                    </span>
                  </div>
                  <div className="flex min-h-[540px] flex-1 items-center justify-center bg-neutral-100 p-3">
                    {previewUrl && previewMime === "application/pdf" ? (
                      <iframe
                        src={previewUrl}
                        title="Invoice PDF Preview"
                        className="h-[620px] w-full rounded border border-neutral-200 bg-white"
                      />
                    ) : previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewUrl}
                        alt="Uploaded invoice scan"
                        className="max-h-[620px] w-auto rounded border border-neutral-200 object-contain"
                      />
                    ) : (
                      <div className="w-full space-y-4 rounded border border-neutral-200 bg-white p-6 text-sm text-neutral-700">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                          Document Preview ({fileName})
                        </p>
                        <div className="border-b border-neutral-100 pb-3">
                          <p className="text-base font-semibold text-neutral-900">
                            {invoice.vendor_name ?? "Unknown Vendor"}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-neutral-500">
                            Invoice #{invoice.invoice_number ?? "N/A"} •{" "}
                            {invoice.invoice_date ?? "N/A"}
                          </p>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {invoice.line_items.map((li, i) => (
                            <div
                              key={i}
                              className="flex justify-between gap-2 text-neutral-600"
                            >
                              <span>
                                {li.description} ({li.quantity ?? 1} ×{" "}
                                {li.unit_price ?? 0})
                              </span>
                              <span className="font-mono text-neutral-900">
                                {li.amount?.toFixed(2) ?? "—"}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1 border-t border-neutral-100 pt-3 text-right font-mono text-xs">
                          <p>Subtotal: {invoice.subtotal?.toFixed(2) ?? "—"}</p>
                          <p>Tax: {invoice.tax?.toFixed(2) ?? "—"}</p>
                          <p className="text-sm font-semibold text-neutral-900">
                            Total: {invoice.currency}{" "}
                            {invoice.total?.toFixed(2) ?? "—"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Pane: Trust Verdict + Math Summary + Editable Fields */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Trust Verdict Banner */}
                  <div
                    className={`rounded-lg border p-4 ${
                      verification.status === "safe_to_approve"
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-950"
                        : verification.status === "blocked_duplicate"
                        ? "border-red-300 bg-red-50/70 text-red-950"
                        : "border-amber-300 bg-amber-50/70 text-amber-950"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {verification.status === "safe_to_approve" ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                        ) : verification.status === "blocked_duplicate" ? (
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        )}
                        <div>
                          <h3 className="text-sm font-semibold">
                            {verification.status === "safe_to_approve"
                              ? "Safe to Approve"
                              : verification.status === "blocked_duplicate"
                              ? "Blocked — Potential Duplicate Invoice"
                              : "Needs Human Look"}
                          </h3>
                          <p className="mt-0.5 text-xs opacity-85">
                            {verification.status === "safe_to_approve"
                              ? "Required fields present, totals reconcile, and no duplicate found in the ledger."
                              : "Check the flagged items below before approving for payment."}
                          </p>
                        </div>
                      </div>
                      {isVerifying && (
                        <Loader2 className="h-4 w-4 animate-spin opacity-50" />
                      )}
                    </div>

                    {verification.flags.length > 0 && (
                      <ul className="mt-3 space-y-1.5 border-t border-current/10 pt-2.5 text-xs">
                        {verification.flags.map((flag, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide opacity-75">
                              [{flag.severity}]
                            </span>
                            <span>{flag.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {invoice.extraction_notes && (
                      <p className="mt-2.5 border-t border-current/10 pt-2 text-xs opacity-80">
                        Note: {invoice.extraction_notes}
                      </p>
                    )}
                  </div>

                  {/* Math Reconciliation Summary */}
                  <div className="grid grid-cols-3 divide-x divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
                    <div className="px-4 py-3">
                      <p className="text-[11px] font-medium text-neutral-500">
                        Line Items Sum
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-neutral-900 tabular-nums">
                        {verification.math_summary.line_items_sum !== null
                          ? `${invoice.currency} ${verification.math_summary.line_items_sum.toFixed(
                              2
                            )}`
                          : "—"}
                      </p>
                    </div>
                    <div className="px-4 py-3">
                      <p className="text-[11px] font-medium text-neutral-500">
                        Expected Total
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-neutral-900 tabular-nums">
                        {verification.math_summary.expected_total !== null
                          ? `${invoice.currency} ${verification.math_summary.expected_total.toFixed(
                              2
                            )}`
                          : "—"}
                      </p>
                    </div>
                    <div className="px-4 py-3">
                      <p className="text-[11px] font-medium text-neutral-500">
                        Discrepancy
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                          verification.math_summary.discrepancy &&
                          Math.abs(verification.math_summary.discrepancy) > 0.02
                            ? "text-red-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {verification.math_summary.discrepancy !== null
                          ? `${
                              verification.math_summary.discrepancy > 0
                                ? "+"
                                : ""
                            }${verification.math_summary.discrepancy.toFixed(2)}`
                          : "0.00"}
                      </p>
                    </div>
                  </div>

                  {/* Editable Structured Fields */}
                  <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-5">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                      <h3 className="text-sm font-semibold text-neutral-900">
                        Extracted Fields
                      </h3>
                      <span className="text-xs text-neutral-500">
                        Edits re-verify automatically
                      </span>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Vendor Name
                        </label>
                        <input
                          type="text"
                          value={invoice.vendor_name ?? ""}
                          onChange={(e) =>
                            updateField("vendor_name", e.target.value || null)
                          }
                          className={fieldInputClass("vendor_name")}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Invoice Number
                        </label>
                        <input
                          type="text"
                          value={invoice.invoice_number ?? ""}
                          onChange={(e) =>
                            updateField(
                              "invoice_number",
                              e.target.value || null
                            )
                          }
                          className={fieldInputClass(
                            "invoice_number",
                            "font-mono"
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Invoice Date (YYYY-MM-DD)
                        </label>
                        <input
                          type="text"
                          value={invoice.invoice_date ?? ""}
                          onChange={(e) =>
                            updateField("invoice_date", e.target.value || null)
                          }
                          className={fieldInputClass(
                            "invoice_date",
                            "font-mono"
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Due Date (YYYY-MM-DD)
                        </label>
                        <input
                          type="text"
                          value={invoice.due_date ?? ""}
                          onChange={(e) =>
                            updateField("due_date", e.target.value || null)
                          }
                          className={fieldInputClass("due_date", "font-mono")}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          PO Number
                        </label>
                        <input
                          type="text"
                          value={invoice.po_number ?? ""}
                          onChange={(e) =>
                            updateField("po_number", e.target.value || null)
                          }
                          className={fieldInputClass("po_number", "font-mono")}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Currency
                        </label>
                        <input
                          type="text"
                          value={invoice.currency}
                          onChange={(e) =>
                            updateField("currency", e.target.value || "USD")
                          }
                          className={fieldInputClass("currency", "font-mono")}
                        />
                      </div>
                    </div>

                    <div className="grid gap-3.5 border-t border-neutral-100 pt-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Subtotal
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={invoice.subtotal ?? ""}
                          onChange={(e) =>
                            updateField(
                              "subtotal",
                              e.target.value === ""
                                ? null
                                : Number(e.target.value)
                            )
                          }
                          className={fieldInputClass(
                            "subtotal",
                            "font-mono tabular-nums"
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Tax
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={invoice.tax ?? ""}
                          onChange={(e) =>
                            updateField(
                              "tax",
                              e.target.value === ""
                                ? null
                                : Number(e.target.value)
                            )
                          }
                          className={fieldInputClass(
                            "tax",
                            "font-mono tabular-nums"
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600">
                          Total
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={invoice.total ?? ""}
                          onChange={(e) =>
                            updateField(
                              "total",
                              e.target.value === ""
                                ? null
                                : Number(e.target.value)
                            )
                          }
                          className={fieldInputClass(
                            "total",
                            "font-mono font-semibold tabular-nums"
                          )}
                        />
                      </div>
                    </div>

                    {/* Line Items */}
                    <div className="border-t border-neutral-100 pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-medium text-neutral-600">
                          Line Items ({invoice.line_items.length})
                        </span>
                        <button
                          type="button"
                          onClick={addLineItem}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add row
                        </button>
                      </div>

                      {invoice.line_items.length > 0 && (
                        <div className="mb-1.5 grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-neutral-400">
                          <span className="col-span-5">Description</span>
                          <span className="col-span-2">Qty</span>
                          <span className="col-span-2">Unit Price</span>
                          <span className="col-span-2">Amount</span>
                          <span className="col-span-1" />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {invoice.line_items.map((item, idx) => {
                          const rowFlagged = flaggedFields.has(
                            `line_items.${idx}`
                          );
                          return (
                            <div
                              key={idx}
                              className={`grid grid-cols-12 items-center gap-2 rounded-md p-1 ${
                                rowFlagged
                                  ? "bg-amber-50/70 ring-1 ring-amber-300"
                                  : ""
                              }`}
                            >
                              <input
                                type="text"
                                value={item.description}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    "description",
                                    e.target.value
                                  )
                                }
                                placeholder="Description"
                                className="col-span-5 rounded border border-neutral-300 bg-white px-2 py-1 text-xs focus:border-neutral-900 focus:outline-none"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={item.quantity ?? ""}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    "quantity",
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value)
                                  )
                                }
                                placeholder="Qty"
                                className="col-span-2 rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-neutral-900 focus:outline-none"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={item.unit_price ?? ""}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    "unit_price",
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value)
                                  )
                                }
                                placeholder="Unit"
                                className="col-span-2 rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-neutral-900 focus:outline-none"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={item.amount ?? ""}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    "amount",
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value)
                                  )
                                }
                                placeholder="Amount"
                                className="col-span-2 rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs font-medium tabular-nums focus:border-neutral-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => removeLineItem(idx)}
                                className="col-span-1 flex justify-center text-neutral-400 transition-colors hover:text-red-600"
                                title="Remove line item"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Duplicate Override & Action Buttons */}
                    {isBlockedDuplicate && (
                      <label className="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                        <input
                          type="checkbox"
                          checked={overrideDuplicate}
                          onChange={(e) =>
                            setOverrideDuplicate(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded border-red-300 text-neutral-900 focus:ring-neutral-900"
                        />
                        I have verified with the supplier that this is not a
                        duplicate payment and want to override the block.
                      </label>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={exportJson}
                          className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Export JSON
                        </button>
                        <button
                          type="button"
                          onClick={exportCsv}
                          className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Export CSV
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={
                          isSaving || (isBlockedDuplicate && !overrideDuplicate)
                        }
                        onClick={() => void handleApproveAndSave()}
                        className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isSaving && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Approve &amp; Record to Ledger
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!invoice && !isExtracting && (
              <div className="rounded-lg border border-neutral-200 bg-white px-6 py-12 text-center">
                <p className="text-sm font-medium text-neutral-900">
                  No invoice loaded
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  Upload a PDF or scan from{" "}
                  <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-neutral-700">
                    sample-invoices/
                  </code>{" "}
                  or select a sample scenario above to begin verification.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
