import { GoogleGenAI, Type } from "@google/genai";
import { ExtractedInvoiceSchema, type ExtractedInvoice } from "./invoice-schema";

const SYSTEM_INSTRUCTION = `You are an accounts-payable invoice extraction assistant for a city council.
Extract structured data from the uploaded supplier invoice (PDF or image scan).

Rules for trustworthiness:
1. NEVER guess or fabricate values. If a field is missing, illegible, cut off, or obscured, return null for that field and add the field name to "uncertain_fields".
2. Normalize dates to ISO YYYY-MM-DD format when unambiguous. If the date format is ambiguous (e.g. 04/05/2026 could be Apr 5 or May 4), pick the most likely based on locale/currency cues and add "invoice_date" or "due_date" to "uncertain_fields" with an explanation in "extraction_notes".
3. Extract all line items if present. If line items are not itemized, return an empty array [].
4. For numbers (subtotal, tax, total, quantity, unit_price, amount), return plain numeric values without currency symbols.
5. Set "overall_confidence" to "high" only if the document is crisp and all key fields are clearly legible; "medium" if minor ambiguity exists; "low" if it is a blurry/skewed scan, handwritten, or missing critical numbers.`;

const FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

function isTransientCapacityError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

export async function extractInvoiceWithGemini(
  fileBuffer: Buffer,
  mimeType: string
): Promise<ExtractedInvoice> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to .env.local (get a free key at Google AI Studio)."
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
  let lastError: unknown = null;

  for (const model of FALLBACK_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  data: fileBuffer.toString("base64"),
                  mimeType,
                },
              },
              {
                text: `${SYSTEM_INSTRUCTION}\n\nExtract the structured invoice fields from this document. Return valid JSON matching the schema.`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              vendor_name: { type: Type.STRING, nullable: true },
              invoice_number: { type: Type.STRING, nullable: true },
              invoice_date: { type: Type.STRING, nullable: true },
              due_date: { type: Type.STRING, nullable: true },
              po_number: { type: Type.STRING, nullable: true },
              currency: { type: Type.STRING },
              subtotal: { type: Type.NUMBER, nullable: true },
              tax: { type: Type.NUMBER, nullable: true },
              total: { type: Type.NUMBER, nullable: true },
              line_items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    quantity: { type: Type.NUMBER, nullable: true },
                    unit_price: { type: Type.NUMBER, nullable: true },
                    amount: { type: Type.NUMBER, nullable: true },
                  },
                  required: ["description"],
                },
              },
              overall_confidence: {
                type: Type.STRING,
                enum: ["high", "medium", "low"],
              },
              uncertain_fields: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              extraction_notes: { type: Type.STRING, nullable: true },
            },
            required: [
              "vendor_name",
              "invoice_number",
              "invoice_date",
              "currency",
              "total",
              "line_items",
              "overall_confidence",
              "uncertain_fields",
            ],
          },
        },
      });

      const text = response.text;
      if (!text) {
        throw new Error("Gemini returned an empty response.");
      }

      const rawJson = JSON.parse(text);
      return ExtractedInvoiceSchema.parse(rawJson);
    } catch (err) {
      lastError = err;
      if (!isTransientCapacityError(err)) {
        throw err;
      }
      // Transient 503/429 — try next fallback model
    }
  }

  throw new Error(
    `AI extraction service is temporarily experiencing high demand across fallback models. Please try again in a few seconds. (${
      lastError instanceof Error ? lastError.message : "503 UNAVAILABLE"
    })`
  );
}
