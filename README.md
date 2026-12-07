# The Invoice That Almost Got Paid: <Aman Kishor>

## The problem, in my words
A city council's accounts team processes hundreds of supplier invoices every week as PDFs and image scans. Manually retyping those invoices into the payment system is slow and error-prone—and last month, one invoice was paid twice.

The team needs a lightweight web tool that uses AI to extract structured invoice data **without asking the clerk to trust the AI blindly**. A clerk should be able to upload an invoice, view it side-by-side with the extracted fields, and immediately see what is **safe to approve** versus what **needs a human look** (or is **blocked as a duplicate**).

## Questions I asked (and the answers), and questions I'd still ask
**Questions I asked:**
- *Is there any template for uploading invoices, or any required formats (PNG, Excel, CSV, PDF)?*
  - *(No reply received yet — assumed PDFs and common image scans PNG/JPG/WebP per the brief.)*

**Questions I'd still ask the council:**
1. **Payment system export format:** Does your payment system import a specific CSV column layout, XML/BACS batch file, or REST API?
2. **Duplicate override permissions:** Who is authorized to override a duplicate warning if a supplier legitimately sends two invoices with the same amount on the same date?
3. **Credit notes & partial payments:** How should negative totals (credit notes) or partial payments against an existing Purchase Order be handled?
4. **Data retention & privacy:** How long must uploaded invoice documents be retained, and are there redaction or audit-log requirements for bank details?
5. **Approval thresholds:** Should invoices above a certain monetary value automatically require a second finance officer sign-off even when math and fields pass?

## Assumptions I made
- **Supported input formats:** Accepted PDF, PNG, JPG, and WebP files up to 10 MB, matching the brief's "PDFs and scans" requirement.
- **Human-in-the-loop approval:** The tool never auto-pays; a clerk reviews extracted fields side-by-side with the original document, edits any mistakes, and clicks **Approve & Record to Ledger** (or exports JSON/CSV).
- **Duplicate detection rules:** An invoice is blocked as a potential duplicate if (1) the exact file SHA-256 hash was already approved, (2) normalized `(vendor_name, invoice_number)` matches an approved invoice, or (3) normalized `(vendor_name, total, invoice_date)` matches an approved invoice.
- **Persistence:** Uses a local JSON ledger (`data/invoices.json`, falling back to `/tmp/council-invoices.json` on serverless hosts) pre-seeded with 2 sample invoices so duplicate detection works out of the box. In production, this swaps cleanly to Postgres (e.g., Neon or Supabase).

## What I built and how to run it
**CouncilPay Guard** — a Next.js + TypeScript web tool with:
- **Multimodal AI Extraction (`src/lib/extract-with-gemini.ts`):** Uses Google Gemini (`gemini-2.5-flash` with automatic fallback to `gemini-2.5-flash-lite` and `gemini-2.0-flash` on `503`/`429` capacity spikes) and strict JSON schema output + Zod validation (`src/lib/invoice-schema.ts`).
- **Deterministic Verification Engine (`src/lib/verify-invoice.ts`):** Runs code-based checks on every extraction and every clerk edit:
  - Duplicate detection against the approved ledger
  - Line-item math (`quantity × unit_price == amount`), `sum(line_items) == subtotal`, and `subtotal + tax == total` (tolerance `0.02`)
  - Missing critical fields (`vendor_name`, `invoice_number`, `invoice_date`, `total`)
  - Date sanity (invalid format, future date, stale > 1 year, `due_date < invoice_date`)
  - AI confidence & uncertain-field flags
- **Split-Screen Clerk Review UI (`src/components/InvoiceWorkbench.tsx`):** Sticky document preview on the left, trust verdict banner + math reconciliation strip + editable fields with live re-verification on the right, **Approved Ledger** tab, and JSON/CSV export.

### Run Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your Gemini API key:
   ```bash
   cp .env.example .env.local
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000). Upload any file from `sample-invoices/` or click **Sample Scenarios** to test without waiting.

## How I checked it works
- Verified code quality and production bundling with `npm run lint` and `npm run build` (both passed with zero errors).
- Tested **5 sample PDF invoices** in `sample-invoices/` (including messy, missing-field, math-error, and duplicate cases):

| # | Test File | Scenario | Verdict & What Was Caught |
|---|-----------|----------|---------------------------|
| 1 | `sample-invoices/sample-clean-invoice.pdf` | Clean supplier invoice (`NWR-2026-310`, `GBP 1320.00`) | **Safe to Approve** — all fields extracted, math reconciles (`0.00` discrepancy), no duplicate. |
| 2 | `sample-invoices/sample-math-mismatch.pdf` | Subtotal `800` + VAT `160` = `960`, but Total printed as `995.00` | **Needs Human Look** — flagged `SUBTOTAL_TAX_TOTAL_MISMATCH` (`+35.00` discrepancy) and highlighted `total`. |
| 3 | `sample-invoices/sample-duplicate-thames-valley.pdf` | Resubmitted invoice matching seeded `INV-2026-0418` (`Thames Valley Civil Works Ltd`) | **Blocked — Potential Duplicate Invoice** — flagged `DUPLICATE_INVOICE_NUMBER`, Approve button locked unless explicitly overridden. |
| 4 | `sample-invoices/sample-missing-fields-credit.pdf` | Unreadable invoice number, ambiguous date `04/05/2026`, negative credit total `-120.00` | **Needs Human Look** — flagged `MISSING_INVOICE_NUMBER`, `NON_POSITIVE_TOTAL`, and AI uncertainty. |
| 5 | `sample-invoices/sample-line-math-and-date.pdf` | Line item `5 × 45.00 = 225.00` printed as `250.00`, and `due_date` earlier than `invoice_date` | **Needs Human Look** — flagged `LINE_ITEM_MATH_MISMATCH` (row highlighted) and `DUE_BEFORE_INVOICE_DATE`. |

## How I used AI tools
- **Coding Agent (Antigravity):** Used to scaffold the Next.js App Router project, TypeScript/Zod schemas, deterministic verification engine, API routes, sample test PDFs, and split-screen review UI. I reviewed all generated files, fixed Next.js 16 `cacheComponents` prerendering rules, and refined the UI to a neutral enterprise layout.
- **Runtime AI (`gemini-2.5-flash`):** Used strictly for structured extraction from PDFs/scans. All math reconciliation, date checks, and duplicate blocking are handled deterministically in TypeScript so AI never makes the final payment-safety decision.

## What I'd do next with more time
- Replace the JSON file ledger with **Postgres (Neon/Supabase)** and object storage (S3/R2) for multi-clerk concurrency and full audit trails.
- Add **Purchase Order (PO) matching** against open council POs and automated **Vitest** unit tests for edge-case tax/currency rules.
- Add **role-based authentication** so only senior finance officers can override duplicate blocks.

## Demo: <https://www.youtube.com/watch?v=tbg3LJfkQhw>
