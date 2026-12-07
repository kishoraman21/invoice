import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ExtractedInvoiceSchema, type StoredInvoice } from "@/lib/invoice-schema";
import { addInvoice, deleteInvoice, readInvoices } from "@/lib/store";
import { verifyInvoice } from "@/lib/verify-invoice";

export async function GET() {
  const invoices = await readInvoices();
  return NextResponse.json({ invoices });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const invoice = ExtractedInvoiceSchema.parse(body.invoice);
    const fileName =
      typeof body.file_name === "string" && body.file_name.trim()
        ? body.file_name.trim()
        : "manual-entry.pdf";
    const fileHash =
      typeof body.file_hash === "string" ? body.file_hash : undefined;
    const approvedBy =
      typeof body.approved_by === "string" && body.approved_by.trim()
        ? body.approved_by.trim()
        : "Accounts Clerk";
    const allowDuplicateOverride = Boolean(body.allow_duplicate_override);

    const existingInvoices = await readInvoices();
    const verification = verifyInvoice(invoice, existingInvoices, fileHash);

    if (verification.status === "blocked_duplicate" && !allowDuplicateOverride) {
      return NextResponse.json(
        {
          error:
            "Blocked: This invoice appears to be a duplicate of an already-approved invoice.",
          verification,
        },
        { status: 409 }
      );
    }

    const record: StoredInvoice = {
      id: randomUUID(),
      approved_at: new Date().toISOString(),
      approved_by: approvedBy,
      file_name: fileName,
      file_hash: fileHash,
      invoice,
      verification_status: verification.status,
    };

    const invoices = await addInvoice(record);
    return NextResponse.json({ record, invoices }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save invoice.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id parameter." }, { status: 400 });
  }
  const invoices = await deleteInvoice(id);
  return NextResponse.json({ invoices });
}
