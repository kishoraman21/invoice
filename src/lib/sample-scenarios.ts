import type { ExtractedInvoice } from "./invoice-schema";

export interface SampleScenario {
  id: string;
  label: string;
  description: string;
  fileName: string;
  invoice: ExtractedInvoice;
}

export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: "clean",
    label: "Clean Invoice (Safe)",
    description: "Validates math, dates, and uniqueness cleanly.",
    fileName: "greenway-parks-inv-882.pdf",
    invoice: {
      vendor_name: "Greenway Grounds & Parks Ltd",
      invoice_number: "GWP-2026-882",
      invoice_date: "2026-12-04",
      due_date: "2027-01-03",
      po_number: "PO-CC-7904",
      currency: "GBP",
      subtotal: 1450.0,
      tax: 290.0,
      total: 1740.0,
      line_items: [
        {
          description: "Winter tree pruning — Central Park",
          quantity: 10,
          unit_price: 95.0,
          amount: 950.0,
        },
        {
          description: "Green waste disposal & chipping",
          quantity: 2,
          unit_price: 250.0,
          amount: 500.0,
        },
      ],
      overall_confidence: "high",
      uncertain_fields: [],
      extraction_notes: null,
    },
  },
  {
    id: "messy-math",
    label: "Messy Scan (Math + Confidence)",
    description: "Simulates a blurry scan with a line-item math mismatch.",
    fileName: "apex-electrical-scan.jpg",
    invoice: {
      vendor_name: "Apex Streetlight Electrical",
      invoice_number: "ASE-4410",
      invoice_date: "2026-12-01",
      due_date: "2026-12-31",
      po_number: null,
      currency: "GBP",
      subtotal: 800.0,
      tax: 160.0,
      total: 990.0,
      line_items: [
        {
          description: "LED lamp replacement (Ward 2)",
          quantity: 4,
          unit_price: 150.0,
          amount: 600.0,
        },
        {
          description: "Emergency callout fee",
          quantity: 1,
          unit_price: 200.0,
          amount: 200.0,
        },
      ],
      overall_confidence: "low",
      uncertain_fields: ["total", "po_number"],
      extraction_notes:
        "Bottom right corner is creased; total may read 960.00 or 990.00.",
    },
  },
  {
    id: "duplicate",
    label: "Duplicate Invoice (Blocked)",
    description: "Matches seeded Thames Valley invoice INV-2026-0418.",
    fileName: "thames-valley-resubmitted.pdf",
    invoice: {
      vendor_name: "Thames Valley Civil Works Ltd",
      invoice_number: "INV-2026-0418",
      invoice_date: "2026-11-28",
      due_date: "2026-12-28",
      po_number: "PO-CC-7741",
      currency: "GBP",
      subtotal: 4200.0,
      tax: 840.0,
      total: 5040.0,
      line_items: [
        {
          description: "Pothole resurfacing — High Street Ward 3",
          quantity: 12,
          unit_price: 250.0,
          amount: 3000.0,
        },
        {
          description: "Traffic management & signage (3 days)",
          quantity: 3,
          unit_price: 400.0,
          amount: 1200.0,
        },
      ],
      overall_confidence: "high",
      uncertain_fields: [],
      extraction_notes: null,
    },
  },
];
