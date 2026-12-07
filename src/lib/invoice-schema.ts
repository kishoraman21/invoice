import { z } from "zod";

export const LineItemSchema = z.object({
  description: z.string().min(1, "Description is required"),
  quantity: z.number().nullable(),
  unit_price: z.number().nullable(),
  amount: z.number().nullable(),
});

export const ConfidenceLevelSchema = z.enum(["high", "medium", "low"]);

export const ExtractedInvoiceSchema = z.object({
  vendor_name: z.string().nullable(),
  invoice_number: z.string().nullable(),
  invoice_date: z.string().nullable(),
  due_date: z.string().nullable(),
  po_number: z.string().nullable(),
  currency: z.string().default("USD"),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable(),
  line_items: z.array(LineItemSchema).default([]),
  overall_confidence: ConfidenceLevelSchema.default("medium"),
  uncertain_fields: z.array(z.string()).default([]),
  extraction_notes: z.string().nullable().default(null),
});

export type LineItem = z.infer<typeof LineItemSchema>;
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;
export type ExtractedInvoice = z.infer<typeof ExtractedInvoiceSchema>;

export type FlagSeverity = "blocker" | "warning" | "info";

export interface VerificationFlag {
  code: string;
  severity: FlagSeverity;
  field?: string;
  message: string;
}

export type TrustStatus =
  | "safe_to_approve"
  | "needs_human_look"
  | "blocked_duplicate";

export interface StoredInvoice {
  id: string;
  approved_at: string;
  approved_by: string;
  file_name: string;
  file_hash?: string;
  invoice: ExtractedInvoice;
  verification_status: TrustStatus;
}

export interface VerificationResult {
  status: TrustStatus;
  flags: VerificationFlag[];
  duplicate_match: StoredInvoice | null;
  math_summary: {
    line_items_sum: number | null;
    expected_total: number | null;
    discrepancy: number | null;
  };
}
