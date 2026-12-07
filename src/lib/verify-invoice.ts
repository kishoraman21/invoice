import type {
  ExtractedInvoice,
  StoredInvoice,
  TrustStatus,
  VerificationFlag,
  VerificationResult,
} from "./invoice-schema";

const CURRENCY_TOLERANCE = 0.02;

function normalizeText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function isValidIsoDate(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime());
}

export function verifyInvoice(
  invoice: ExtractedInvoice,
  existingInvoices: StoredInvoice[],
  fileHash?: string
): VerificationResult {
  const flags: VerificationFlag[] = [];
  let duplicateMatch: StoredInvoice | null = null;

  // 1. Duplicate Detection (prevents double-payment)
  const normVendor = normalizeText(invoice.vendor_name);
  const normInvNum = normalizeText(invoice.invoice_number);

  for (const existing of existingInvoices) {
    if (fileHash && existing.file_hash && existing.file_hash === fileHash) {
      duplicateMatch = existing;
      flags.push({
        code: "DUPLICATE_FILE",
        severity: "blocker",
        message: `Exact same file ("${existing.file_name}") was already approved on ${new Date(
          existing.approved_at
        ).toLocaleDateString()}.`,
      });
      break;
    }

    const existingVendor = normalizeText(existing.invoice.vendor_name);
    const existingInvNum = normalizeText(existing.invoice.invoice_number);

    if (normVendor && normInvNum && existingVendor === normVendor && existingInvNum === normInvNum) {
      duplicateMatch = existing;
      flags.push({
        code: "DUPLICATE_INVOICE_NUMBER",
        severity: "blocker",
        field: "invoice_number",
        message: `Potential duplicate: Invoice #${existing.invoice.invoice_number} from ${existing.invoice.vendor_name} was already approved on ${new Date(
          existing.approved_at
        ).toLocaleDateString()}.`,
      });
      break;
    }

    if (
      normVendor &&
      existingVendor === normVendor &&
      invoice.total !== null &&
      existing.invoice.total !== null &&
      Math.abs(invoice.total - existing.invoice.total) <= CURRENCY_TOLERANCE &&
      invoice.invoice_date &&
      existing.invoice.invoice_date === invoice.invoice_date
    ) {
      duplicateMatch = existing;
      flags.push({
        code: "POTENTIAL_DUPLICATE_AMOUNT_DATE",
        severity: "blocker",
        field: "total",
        message: `Possible duplicate: ${existing.invoice.vendor_name} already has an approved invoice for ${existing.invoice.currency} ${existing.invoice.total.toFixed(
          2
        )} dated ${existing.invoice.invoice_date} (#${existing.invoice.invoice_number ?? "N/A"}).`,
      });
      break;
    }
  }

  // 2. Critical Field Completeness
  if (!invoice.vendor_name?.trim()) {
    flags.push({
      code: "MISSING_VENDOR",
      severity: "warning",
      field: "vendor_name",
      message: "Vendor name could not be extracted.",
    });
  }

  if (!invoice.invoice_number?.trim()) {
    flags.push({
      code: "MISSING_INVOICE_NUMBER",
      severity: "warning",
      field: "invoice_number",
      message: "Invoice number is missing (needed to prevent duplicate payments).",
    });
  }

  if (!invoice.invoice_date?.trim()) {
    flags.push({
      code: "MISSING_INVOICE_DATE",
      severity: "warning",
      field: "invoice_date",
      message: "Invoice date is missing.",
    });
  }

  if (invoice.total === null || Number.isNaN(invoice.total)) {
    flags.push({
      code: "MISSING_TOTAL",
      severity: "warning",
      field: "total",
      message: "Total amount could not be extracted.",
    });
  } else if (invoice.total <= 0) {
    flags.push({
      code: "NON_POSITIVE_TOTAL",
      severity: "warning",
      field: "total",
      message: `Total amount (${invoice.total}) is zero or negative (check if this is a credit note).`,
    });
  }

  // 3. Math Reconciliation
  let lineItemsSum: number | null = null;
  if (invoice.line_items.length > 0) {
    const amounts = invoice.line_items
      .map((item) => item.amount)
      .filter((a): a is number => a !== null && !Number.isNaN(a));

    if (amounts.length === invoice.line_items.length) {
      lineItemsSum = roundCurrency(amounts.reduce((acc, val) => acc + val, 0));
    }

    invoice.line_items.forEach((item, idx) => {
      if (
        item.quantity !== null &&
        item.unit_price !== null &&
        item.amount !== null
      ) {
        const expectedLine = roundCurrency(item.quantity * item.unit_price);
        if (Math.abs(expectedLine - item.amount) > CURRENCY_TOLERANCE) {
          flags.push({
            code: "LINE_ITEM_MATH_MISMATCH",
            severity: "warning",
            field: `line_items.${idx}`,
            message: `Line item ${idx + 1} ("${item.description}"): ${item.quantity} × ${item.unit_price} = ${expectedLine.toFixed(
              2
            )}, but line amount says ${item.amount.toFixed(2)}.`,
          });
        }
      }
    });
  }

  const taxVal = invoice.tax ?? 0;
  let expectedTotal: number | null = null;
  let discrepancy: number | null = null;

  if (invoice.subtotal !== null && invoice.total !== null) {
    expectedTotal = roundCurrency(invoice.subtotal + taxVal);
    discrepancy = roundCurrency(invoice.total - expectedTotal);
    if (Math.abs(discrepancy) > CURRENCY_TOLERANCE) {
      flags.push({
        code: "SUBTOTAL_TAX_TOTAL_MISMATCH",
        severity: "warning",
        field: "total",
        message: `Subtotal (${invoice.subtotal.toFixed(2)}) + Tax (${taxVal.toFixed(
          2
        )}) = ${expectedTotal.toFixed(2)}, which does not match Total (${invoice.total.toFixed(
          2
        )}).`,
      });
    }
  }

  if (lineItemsSum !== null && invoice.subtotal !== null) {
    const subDiff = roundCurrency(invoice.subtotal - lineItemsSum);
    if (Math.abs(subDiff) > CURRENCY_TOLERANCE) {
      flags.push({
        code: "LINE_ITEMS_SUBTOTAL_MISMATCH",
        severity: "warning",
        field: "subtotal",
        message: `Line items sum to ${lineItemsSum.toFixed(
          2
        )}, but Subtotal says ${invoice.subtotal.toFixed(2)}.`,
      });
    }
  } else if (lineItemsSum !== null && invoice.subtotal === null && invoice.total !== null) {
    expectedTotal = roundCurrency(lineItemsSum + taxVal);
    discrepancy = roundCurrency(invoice.total - expectedTotal);
    if (Math.abs(discrepancy) > CURRENCY_TOLERANCE) {
      flags.push({
        code: "LINE_ITEMS_TOTAL_MISMATCH",
        severity: "warning",
        field: "total",
        message: `Line items (${lineItemsSum.toFixed(2)}) + Tax (${taxVal.toFixed(
          2
        )}) = ${expectedTotal.toFixed(2)}, but Total says ${invoice.total.toFixed(2)}.`,
      });
    }
  }

  // 4. Date Sanity Checks
  if (invoice.invoice_date && !isValidIsoDate(invoice.invoice_date)) {
    flags.push({
      code: "INVALID_INVOICE_DATE",
      severity: "warning",
      field: "invoice_date",
      message: `Invoice date "${invoice.invoice_date}" is not a valid YYYY-MM-DD date.`,
    });
  } else if (invoice.invoice_date) {
    const invDate = new Date(`${invoice.invoice_date}T00:00:00Z`);
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

    if (invDate > tomorrow) {
      flags.push({
        code: "FUTURE_INVOICE_DATE",
        severity: "warning",
        field: "invoice_date",
        message: `Invoice date (${invoice.invoice_date}) is in the future.`,
      });
    } else if (invDate < oneYearAgo) {
      flags.push({
        code: "STALE_INVOICE_DATE",
        severity: "warning",
        field: "invoice_date",
        message: `Invoice date (${invoice.invoice_date}) is more than 1 year old.`,
      });
    }

    if (invoice.due_date && isValidIsoDate(invoice.due_date)) {
      const dueDate = new Date(`${invoice.due_date}T00:00:00Z`);
      if (dueDate < invDate) {
        flags.push({
          code: "DUE_BEFORE_INVOICE_DATE",
          severity: "warning",
          field: "due_date",
          message: `Due date (${invoice.due_date}) is earlier than invoice date (${invoice.invoice_date}).`,
        });
      }
    }
  }

  // 5. AI Confidence & Uncertainty
  if (invoice.overall_confidence === "low" || invoice.uncertain_fields.length > 0) {
    const fieldsText =
      invoice.uncertain_fields.length > 0
        ? `Uncertain fields: ${invoice.uncertain_fields.join(", ")}.`
        : "Overall extraction confidence is low.";
    flags.push({
      code: "LOW_AI_CONFIDENCE",
      severity: "warning",
      message: `AI flagged readability issues — ${fieldsText}`,
    });
  }

  // 6. Determine overall TrustStatus
  let status: TrustStatus = "safe_to_approve";
  if (duplicateMatch) {
    status = "blocked_duplicate";
  } else if (flags.some((f) => f.severity === "blocker" || f.severity === "warning")) {
    status = "needs_human_look";
  }

  return {
    status,
    flags,
    duplicate_match: duplicateMatch,
    math_summary: {
      line_items_sum: lineItemsSum,
      expected_total: expectedTotal,
      discrepancy,
    },
  };
}
