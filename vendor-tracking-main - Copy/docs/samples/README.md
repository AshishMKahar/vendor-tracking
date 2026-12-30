# Sample files

## `vendor-tracking-sample.xlsx` – C4 Excel import test file

Generated from the demo data with `npm run sample:excel` (builder: `src/data/__tests__/helpers/sampleExcel.ts`).
Exactly the company format (`docs/company_excel_format.xlsx`): two header rows, SL No … Qty, SOP / EOP of all 13 stages,
**no dispatch date column**. The dates are fixed when the file is generated; the import check doesn't depend on today.

**Expected result** when you import it into the demo data (Overview → "+ Add POs" → Import from Excel → Choose Excel file):

| Row | Content | Result |
|-----|---------|--------|
| 3 | PO2627/09001 · SO2526/01543 (existing SO) · Vestal · RM dates filled in | New PO (stage dates are not imported) |
| 4 | PO2627/09002 · SO2627/02001 · Vestal | New PO |
| 5 | PO2627/09003 · SO2627/02002 · Precision Tools | New PO |
| 6 | PO2627/09004 · SO2627/02003 · Sample Fab Works | New PO + **new vendor** |
| 7 | PO2627/09005 · SO2627/02003 · Sample Fab Works | New PO |
| 8 | empty row | ignored |
| 9 | PO2627/09006 without PO date | "Row 9: PO date missing – row will be skipped." |
| 10 | PO2627/09007 · SO2526/01543 · Precision Tools | "Row 10: SO2526/01543 lists two different suppliers – all POs of one SO must go to the same vendor." |
| 11 | PO2627/09001 again | "Row 11: PO2627/09001 appears more than once in the file – row will be skipped." |
| 12 | PO2627/03437 (demo PO, same SO) | Update – keeps its dispatch date |
| 13 | PO2627/09009 with Qty "two" | "Row 13: quantity missing or not a whole number – row will be skipped." |

Review page – "Show columns ▸": all mandatory columns "Matched" ("Supplier Contact" shows "Found · empty in n rows – OK, the PO is still imported"), the optional
"Dispatch date (planned / current)" show "Optional · not in file", stage columns "Not imported (vendor field)".

Review page – "11 rows in the file: 5 new · 1 update · 4 skipped" (one table; skipped rows tinted red with the marked cell + comment), "New vendor · 1" (Sample Fab
Works, no login yet). The 5 new POs need a dispatch date – enter one per row or use "Set for all new POs". "Import 6 POs"
→ 5 new, 1 updated, 4 skipped, 1 new vendor. The test `src/data/__tests__/excelFiles.test.ts` reads this file with
SheetJS and checks exactly this.

## `../company_excel_format.xlsx` – the company's own sheet (source of truth)

One PO row (PO2627/03437, a demo PO) → **1 updated**, no errors; it keeps its dispatch date. Our export and the empty
template have exactly its two header rows – also checked in `excelFiles.test.ts`.

## `test-plan/` – files for the full test plan (`docs/Test_Plan.pdf`, 29 Dec)

Generated with `npm run sample:excel` (builder: `src/data/__tests__/helpers/testPlanExcel.ts`); the expected results are
checked in `src/data/__tests__/testPlanFiles.test.ts`. Dates are fixed when generated – create them again before a test
that is more than ~2 weeks later.

| File | Content | Expected review page |
|------|---------|----------------------|
| `T1_clean_company_format.xlsx` | company format, 3 new POs (Vestal ×2, Precision ×1) | 3 new · 0 skipped · dates entered in the app |
| `T2_clean_new_vendor_with_dates.xlsx` | with dispatch date columns, supplier "Demo Coil Works", Qty "1,000" | 3 new · 1 new vendor |
| `T3_some_errors.xlsx` | 6 rows | 2 new + 1 update (PO2627/03437) · 3 skipped |
| `T4_all_errors.xlsx` | every import check once (13 rows) | 0 ready · 13 skipped |
| `T5_wrong_columns.xlsx` | "PO Date" / "Qty" renamed | 2 required columns missing |
| `proof-photo-1.jpg`, `proof-photo-2.jpg` | test proof photos (laptop "camera" = file dialog) | – |
| `spec-sample.pdf` | test drawing for the New PO form; also the "not an Excel file" test | – |
