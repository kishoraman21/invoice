import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { extractInvoiceWithGemini } from "@/lib/extract-with-gemini";
import { readInvoices } from "@/lib/store";
import { verifyInvoice } from "@/lib/verify-invoice";

const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No invoice file provided." },
        { status: 400 }
      );
    }

    if (!SUPPORTED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          error: `Unsupported file type "${file.type || "unknown"}". Please upload a PDF, PNG, JPG, or WebP scan.`,
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 10 MB upload limit." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileHash = createHash("sha256").update(buffer).digest("hex");

    const extracted = await extractInvoiceWithGemini(buffer, file.type);
    const existingInvoices = await readInvoices();
    const verification = verifyInvoice(extracted, existingInvoices, fileHash);

    return NextResponse.json({
      file_name: file.name,
      file_hash: fileHash,
      extracted,
      verification,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to process invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
