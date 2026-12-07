import { NextResponse } from "next/server";
import { ExtractedInvoiceSchema } from "@/lib/invoice-schema";
import { readInvoices } from "@/lib/store";
import { verifyInvoice } from "@/lib/verify-invoice";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const invoice = ExtractedInvoiceSchema.parse(body.invoice);
    const fileHash = typeof body.file_hash === "string" ? body.file_hash : undefined;

    const existingInvoices = await readInvoices();
    const verification = verifyInvoice(invoice, existingInvoices, fileHash);

    return NextResponse.json({ verification });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid invoice payload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
