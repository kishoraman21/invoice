import { promises as fs } from "node:fs";
import path from "node:path";
import type { StoredInvoice } from "./invoice-schema";

const LOCAL_DATA_PATH = path.join(process.cwd(), "data", "invoices.json");
const TMP_DATA_PATH = "/tmp/council-invoices.json";

const SEED_INVOICES: StoredInvoice[] = [
  {
    id: "seed-1",
    approved_at: "2026-12-01T10:15:00.000Z",
    approved_by: "Accounts Clerk (Seed)",
    file_name: "thames-valley-inv-0418.pdf",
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
    verification_status: "safe_to_approve",
  },
  {
    id: "seed-2",
    approved_at: "2026-12-03T14:40:00.000Z",
    approved_by: "Accounts Clerk (Seed)",
    file_name: "metro-office-9912.png",
    invoice: {
      vendor_name: "Metro Office Supplies",
      invoice_number: "MOS-9912",
      invoice_date: "2026-12-02",
      due_date: "2027-01-01",
      po_number: "PO-CC-7809",
      currency: "USD",
      subtotal: 315.0,
      tax: 25.2,
      total: 340.2,
      line_items: [
        {
          description: "A4 Recycled Copy Paper (Box of 5 reams)",
          quantity: 10,
          unit_price: 24.5,
          amount: 245.0,
        },
        {
          description: "Laser Toner Cartridge Black",
          quantity: 1,
          unit_price: 70.0,
          amount: 70.0,
        },
      ],
      overall_confidence: "high",
      uncertain_fields: [],
      extraction_notes: null,
    },
    verification_status: "safe_to_approve",
  },
];

async function resolveStorePath(): Promise<string> {
  try {
    await fs.mkdir(path.dirname(LOCAL_DATA_PATH), { recursive: true });
    await fs.access(path.dirname(LOCAL_DATA_PATH));
    return LOCAL_DATA_PATH;
  } catch {
    return TMP_DATA_PATH;
  }
}

export async function readInvoices(): Promise<StoredInvoice[]> {
  const storePath = await resolveStorePath();
  try {
    const raw = await fs.readFile(storePath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredInvoice[]) : SEED_INVOICES;
  } catch {
    await writeInvoices(SEED_INVOICES);
    return SEED_INVOICES;
  }
}

export async function writeInvoices(invoices: StoredInvoice[]): Promise<void> {
  const storePath = await resolveStorePath();
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(invoices, null, 2), "utf-8");
}

export async function addInvoice(record: StoredInvoice): Promise<StoredInvoice[]> {
  const current = await readInvoices();
  const updated = [record, ...current];
  await writeInvoices(updated);
  return updated;
}

export async function deleteInvoice(id: string): Promise<StoredInvoice[]> {
  const current = await readInvoices();
  const updated = current.filter((item) => item.id !== id);
  await writeInvoices(updated);
  return updated;
}
