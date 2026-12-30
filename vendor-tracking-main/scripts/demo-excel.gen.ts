/**
 * Writes the demo Excel files to docs/samples/demo/ (same files as on the login page in demo mode, with today's dates).
 * Run only this one: npm run demo:excel
 * @jest-environment node
 */
import { DEMO_FILES, todayISO } from '@/data';
import { downloadExcel } from '@/platform/excel.web';

it('writes docs/samples/demo/Demo_1 … Demo_4', async () => {
  for (const f of DEMO_FILES) expect(await downloadExcel(f.build(todayISO()), `${process.cwd()}/docs/samples/demo/${f.file}`)).toBe(true);
});
