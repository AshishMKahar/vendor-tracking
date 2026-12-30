/**
 * Writes the Excel files of the test plan to docs/samples/test-plan/ (T1 … T5). Run: npm run sample:excel
 * Same writer as the portal's "Download Excel" (src/platform/excel.web.ts).
 * @jest-environment node
 */
import { todayISO } from '@/data';
import { downloadExcel } from '@/platform/excel.web';
import { TEST_PLAN_DIR, TEST_PLAN_FILES } from '@/data/__tests__/helpers/testPlanExcel';

it(`writes ${TEST_PLAN_DIR}/T1 … T5`, async () => {
  const dir = `${process.cwd()}/${TEST_PLAN_DIR}`; // npm runs scripts from the project folder; the folder is in the repo
  for (const f of TEST_PLAN_FILES) expect(await downloadExcel(f.build(todayISO()), `${dir}/${f.file}`)).toBe(true);
});
