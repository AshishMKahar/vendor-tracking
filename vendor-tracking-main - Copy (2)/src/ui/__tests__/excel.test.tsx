/** Component tests (Phase 8): C4 building blocks of the "+ Add POs" and "Export Excel" dialogs. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ImportRecord } from '@/data';
import {
  CheckOption, ColumnsLine, ImportRowsTable, ImportSection, importRecordText, LockedColumns, NewVendorList,
} from '../Excel';
import { LargeDialog } from '../portal';

describe('C4 import', () => {
  it('columns line: one line when all columns are found, what to do when one is missing – no column table', async () => {
    const { rerender } = await render(<ColumnsLine ok label="All required columns found" />);
    expect(screen.getByText('All required columns found')).toBeTruthy();
    expect(screen.queryByText(/Show columns|rename the headers/)).toBeNull();
    await rerender(<ColumnsLine ok={false} label="2 required columns missing: PO date, Quantity" />);
    expect(screen.getByText(/rename the headers in Excel/)).toBeTruthy();
  });

  it('new vendors without login, "Go to vendor" after the import', async () => {
    const onOpen = jest.fn();
    await render(<>
      <ImportSection tone="blue" title="New vendor · 1" testID="vendors">
        <NewVendorList vendors={[{ name: 'Sample Fab Works' }]} />
      </ImportSection>
      <NewVendorList created vendors={[{ id: 'v-1', name: 'Other Fab' }]} onOpen={onOpen} />
    </>);
    expect(screen.getByText('New vendor · 1')).toBeTruthy();
    expect(screen.getByTestId('new-vendor-Sample Fab Works')).toHaveTextContent(/will be created.*No login yet/);
    expect(screen.queryAllByText('Go to vendor →')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Go to vendor →'));
    expect(onOpen).toHaveBeenCalledWith('v-1');
  });


  it('rows table: update keeps its date, new PO gets a date field, a skipped row marks the cell + comment', async () => {
    const onDate = jest.fn();
    await render(
      <ImportRowsTable showErrors onDispatchChange={onDate} lines={[
        { row: { rowNumber: 3, poNumber: 'PO-OLD', soNumber: 'SO-1', supplier: 'Vestal', part: 'X', quantity: 1 }, status: 'update', newVendor: false, dispatchDate: '2026-12-20' },
        { row: { rowNumber: 4, poNumber: 'PO-NEW', soNumber: 'SO-2', supplier: 'Sample Fab Works', part: 'Y', quantity: 2 }, status: 'new', newVendor: true, dispatchDate: '' },
        { row: { rowNumber: 5, poNumber: 'PO-BAD', soNumber: 'SO-2', supplier: 'Vestal', part: 'Z', quantity: null as unknown as number, poDate: '2026-12-26' },
          status: 'skipped', newVendor: false, dispatchDate: '', quantityText: '1.000',
          problems: [{ field: 'quantity', comment: 'Qty: “1.000” – 1 or 1000? Write the number without dots' }] },
        { row: { rowNumber: 6, poNumber: 'PO-EMPTY', soNumber: 'SO-2', supplier: 'Vestal', quantity: 1 },
          status: 'skipped', newVendor: false, dispatchDate: '', problems: [
            { field: 'poDate', comment: 'PO date: no such column in the file' }, { field: 'part', comment: 'Part: empty – required' }] },
      ]} />);
    expect(screen.getByTestId('file-row-3')).toHaveTextContent(/20 Dec.*stays.*Update/);
    expect(screen.getByTestId('file-row-4')).toHaveTextContent(/Required.*New PO.*New vendor.*Vendor will be created/);
    expect(screen.getByLabelText('Dispatch date PO-NEW: not set')).toBeTruthy();
    expect(screen.getByTestId('file-row-5')).toHaveTextContent(/PO-BAD.*1\.000.*26 Dec 2026.*Skipped.*1 or 1000/);
    expect(screen.getByLabelText('Problem: 1.000')).toBeTruthy(); // the cell that caused it is marked
    expect(screen.getAllByLabelText('Problem: empty')).toHaveLength(2); // EVERY bad cell is marked, an empty one says "empty"
    expect(screen.getByTestId('file-row-6')).toHaveTextContent(/PO date: no such column in the file.*Part: empty – required/);
  });

  it('update rows: the changed cells are marked and the comment says what changes', async () => {
    const base = { soNumber: 'SO-1', supplier: 'Vestal', part: 'X', poDate: '2026-12-19' };
    const { rerender } = await render(<ImportRowsTable lines={[
      { row: { rowNumber: 3, poNumber: 'PO-A', ...base, quantity: 3 }, status: 'update', newVendor: false, dispatchDate: '2027-01-08',
        changes: [{ field: 'quantity', from: '2', to: '3' }] },
      { row: { rowNumber: 4, poNumber: 'PO-B', ...base, quantity: 1 }, status: 'update', newVendor: false, dispatchDate: '2027-01-08', changes: [] },
    ]} />);
    expect(screen.getByTestId('file-row-3')).toHaveTextContent(/8 Jan.*stays.*Update.*Changes: Qty 2 → 3/);
    expect(screen.getByLabelText('Changes from 2 to 3')).toBeTruthy();
    expect(screen.getByTestId('file-row-4')).toHaveTextContent(/No changes – same as in the app/);
    await rerender(<ImportRowsTable done lines={[
      { row: { rowNumber: 3, poNumber: 'PO-A', ...base, quantity: 3 }, status: 'update', newVendor: false, dispatchDate: '2027-01-08',
        changes: [{ field: 'quantity', from: '2', to: '3' }] },
    ]} />);
    expect(screen.getByTestId('file-row-3')).toHaveTextContent(/Updated.*Changed: Qty 2 → 3/);
  });

  it('after the import: Created / Updated / Skipped, no date fields', async () => {
    await render(<ImportRowsTable done lines={[
      { row: { rowNumber: 3, poNumber: 'PO-NEW', soNumber: 'SO-1', supplier: 'Vestal', part: 'X', quantity: 1 }, status: 'new', newVendor: false, dispatchDate: '2027-01-20' },
    ]} />);
    expect(screen.getByTestId('file-row-3')).toHaveTextContent(/20 Jan.*Created/);
    expect(screen.queryByLabelText(/Dispatch date PO-NEW/)).toBeNull();
  });
});

describe('C4 export + recent imports', () => {
  it('checkbox reports its state; locked company columns are shown', async () => {
    const onChange = jest.fn();
    await render(<>
      <LockedColumns title="Company format (always included)" columns="SL No, SO, …" />
      <CheckOption label="Dispatch dates" note="Planned and current" checked={false} onChange={onChange} />
    </>);
    expect(screen.getByTestId('locked-columns')).toHaveTextContent(/Company format \(always included\)SL No, SO/);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await fireEvent.press(screen.getByText('Dispatch dates'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('large dialog: title, tabs/head, body, footer; ✕ closes', async () => {
    const onClose = jest.fn();
    await render(
      <LargeDialog visible title="Add purchase orders" head={<Text>tabs</Text>} footer={<Text>buttons</Text>} onClose={onClose}>
        <Text>body</Text>
      </LargeDialog>,
    );
    expect(screen.getByText('Add purchase orders')).toBeTruthy();
    expect(screen.getByText('tabs')).toBeTruthy();
    expect(screen.getByText('body')).toBeTruthy();
    expect(screen.getByText('buttons')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close dialog'));
    expect(onClose).toHaveBeenCalled();
  });

  it('recent import line', () => {
    const r: ImportRecord = {
      id: 'i1', fileName: 'PO_list.xlsx', importedAt: '2026-12-01T09:30:00', importedBy: 'Purchase team', rowCount: 35,
      created: 30, updated: 3, skipped: 2, vendorsCreated: 1,
    };
    expect(importRecordText(r)).toBe('01 Dec, 09:30 · 35 rows · 30 new, 3 updated, 2 skipped, 1 new vendor · Purchase team');
  });
});
