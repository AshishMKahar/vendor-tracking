/**
 * Writes docs/samples/vendor-tracking-sample.xlsx (C4 test file). Run: npm run sample:excel
 * Uses the same writer as the portal's "Download Excel" (src/platform/excel.web.ts).
 * @jest-environment node
 */
import { todayISO } from '@/data';
import { downloadExcel } from '@/platform/excel.web';
import { buildSampleSheet, SAMPLE_FILE } from '@/data/__tests__/helpers/sampleExcel';

it(`writes ${SAMPLE_FILE}`, async () => {
  const target = `${process.cwd()}/${SAMPLE_FILE}`; // npm runs scripts from the project folder
  expect(await downloadExcel(buildSampleSheet(todayISO()), target)).toBe(true);
});
