// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import type { SplunkEvent, ProcessingStep } from 'propslab-engine';
import { FieldsTab } from '../fields';
import { useAppStore } from '../../../../store/useAppStore';
import { toViewResult } from '../../../../utils/viewResult';
import { makeEvent } from '../../../../test/makeEvent';

// No metadata values, so the tables below hold only the extracted fields;
// the default fields have tests of their own.
function eventWithTrace(fields: Record<string, string>, traces: ProcessingStep[]): SplunkEvent {
  return makeEvent('', {
    fields,
    processingTrace: traces,
    metadata: { index: '', host: '', source: '', sourcetype: '' },
  });
}

// An event with fields from both index-time and search-time phases.
const event = eventWithTrace({ idx_field: 'a', ext_field: 'b', evaled: '1' }, [
  { processor: 'INDEXED_EXTRACTIONS', phase: 'index-time', description: '', fieldsAdded: ['idx_field'] },
  { processor: 'EXTRACT-foo', phase: 'search-time', description: '', fieldsAdded: ['ext_field'] },
  { processor: 'EVAL', phase: 'search-time', description: '', fieldsAdded: ['evaled'] },
]);

const raw = {
  events: [event],
  originalRaw: '',
  eventCount: 1,
  processingSteps: [],
  inputMetadata: { index: 'main', host: '', source: '', sourcetype: '' },
};
const result = toViewResult(raw);

const initial = useAppStore.getState();

describe('FieldsTab', () => {
  beforeEach(() => {
    useAppStore.setState(initial, true);
    useAppStore.setState({ processingResult: result });
  });

  it('renders all fields when phase filter is "All"', () => {
    const { container } = render(<FieldsTab />);
    expect(within(container).getByText('idx_field')).toBeInTheDocument();
    expect(within(container).getByText('ext_field')).toBeInTheDocument();
    expect(within(container).getByText('evaled')).toBeInTheDocument();
    expect(within(container).getByText('3 fields (1 index-time, 2 search-time)')).toBeInTheDocument();
  });

  it('filters to index-time only when Index-time pill is clicked', () => {
    const { container } = render(<FieldsTab />);
    fireEvent.click(within(container).getByRole('button', { name: 'Index-time' }));
    expect(within(container).getByText('idx_field')).toBeInTheDocument();
    expect(within(container).queryByText('ext_field')).not.toBeInTheDocument();
    expect(within(container).queryByText('evaled')).not.toBeInTheDocument();
    // The split is of all the fields: a filter says how many it leaves.
    expect(within(container).getByText('1 of 3 fields (1 index-time, 2 search-time)')).toBeInTheDocument();
  });

  it('filters to search-time only when Search-time pill is clicked', () => {
    const { container } = render(<FieldsTab />);
    fireEvent.click(within(container).getByRole('button', { name: 'Search-time' }));
    expect(within(container).queryByText('idx_field')).not.toBeInTheDocument();
    expect(within(container).getByText('ext_field')).toBeInTheDocument();
    expect(within(container).getByText('evaled')).toBeInTheDocument();
    expect(within(container).getByText('2 of 3 fields (1 index-time, 2 search-time)')).toBeInTheDocument();
  });

  it('lists the metadata as default fields, index-time, and an extracted field of the same name wins (#741)', () => {
    const events = [
      makeEvent('', {
        fields: { ext_field: 'b' },
        metadata: { index: 'main', host: 'web01', source: '', sourcetype: 'st' },
      }),
      makeEvent('', {
        fields: { host: 'from_raw' },
        metadata: { index: 'main', host: 'web02', source: '', sourcetype: 'st' },
      }),
    ];
    useAppStore.setState({ processingResult: toViewResult({ ...raw, events, eventCount: 2 }) });
    const { container } = render(<FieldsTab />);
    fireEvent.click(within(container).getByRole('button', { name: 'Index-time' }));
    // host, sourcetype and index; source is empty, so it has no row. ext_field has no step in this fixture.
    expect(within(container).getByText('3 of 4 fields (3 default, 1 no phase)')).toBeInTheDocument();
    expect(within(container).queryByText('source')).not.toBeInTheDocument();
    const host = within(container).getByText('host').closest('tr')!;
    expect(host).toHaveTextContent('default');
    expect(host).toHaveTextContent('2/2');
    expect(host).toHaveTextContent('from_raw, web01');
  });

  it('makes the rows one Tab stop that the arrow keys move, so a row can open its menu from the keyboard (#745)', () => {
    const { container } = render(<FieldsTab />);
    const rows = () => [...container.querySelectorAll<HTMLElement>('tbody tr[data-field-row]')];
    expect(rows().map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    rows()[0]!.focus();
    fireEvent.keyDown(rows()[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows()[1]);
    expect(rows().map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    // Shift+F10 alone, with no contextmenu event from the browser, as in Safari (#933).
    fireEvent.keyDown(rows()[1]!, { key: 'F10', shiftKey: true });
    expect(within(document.body).getByRole('menuitem', { name: 'Create FIELDALIAS…' })).toBeInTheDocument();
    // Chromium sends its own event for the key as well; it opens no second menu.
    fireEvent.contextMenu(rows()[1]!);
    expect(within(document.body).getAllByRole('menu')).toHaveLength(1);
  });

  it('filters by name when searching', () => {
    const { container } = render(<FieldsTab />);
    const search = within(container).getByPlaceholderText('Search fields...');
    fireEvent.change(search, { target: { value: 'ext' } });
    expect(within(container).getByText('ext_field')).toBeInTheDocument();
    expect(within(container).queryByText('idx_field')).not.toBeInTheDocument();
  });
});

describe('FieldsTab — accessibility (#320)', () => {
  beforeEach(() => {
    useAppStore.setState(initial, true);
    useAppStore.setState({ processingResult: result });
  });

  it('marks the selected phase filter as pressed', () => {
    const { container } = render(<FieldsTab />);
    const all = within(container).getByRole('button', { name: 'All' });
    const index = within(container).getByRole('button', { name: 'Index-time' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(index).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(index);
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(index).toHaveAttribute('aria-pressed', 'true');
  });

  it('exposes the sort order on the sorted column only', () => {
    const { container } = render(<FieldsTab />);
    const header = (label: string) => within(container).getByRole('columnheader', { name: new RegExp(`^${label}`) });
    expect(header('Events')).toHaveAttribute('aria-sort', 'descending');
    expect(header('Field Name')).not.toHaveAttribute('aria-sort');

    fireEvent.click(within(container).getByRole('button', { name: 'Field Name' }));
    expect(header('Field Name')).toHaveAttribute('aria-sort', 'ascending');
    expect(header('Events')).not.toHaveAttribute('aria-sort');

    fireEvent.click(within(container).getByRole('button', { name: 'Field Name' }));
    expect(header('Field Name')).toHaveAttribute('aria-sort', 'descending');
  });
});

describe('FieldsTab — nested field counts (#316)', () => {
  it("counts each collapsed parent's immediate children", () => {
    useAppStore.setState(initial, true);
    const json = eventWithTrace({ a: '{}', 'a.b': '{}', 'a.b.c': '1', 'a.b.d': '2', 'a.e': '3', z: 'x' }, []);
    useAppStore.setState({
      processingResult: toViewResult({
        events: [json],
        originalRaw: '',
        eventCount: 1,
        processingSteps: [],
        inputMetadata: { index: 'main', host: '', source: '', sourcetype: '' },
      }),
    });
    const { container } = render(<FieldsTab />);
    // Parents collapse on load, so only `a` and `z` show, with a's two
    // immediate children (a.b, a.e) counted — not a.b's own.
    expect(within(container).getByText('(2)')).toBeInTheDocument();
    fireEvent.click(within(container).getByRole('button', { name: 'Toggle a' }));
    const expands = within(container)
      .getAllByRole('button', { name: /^Toggle / })
      .filter((b) => b.getAttribute('aria-expanded') === 'false');
    expect(expands).toHaveLength(1); // a.b, still collapsed
    expect(within(container).getByText('(2)')).toBeInTheDocument();
  });

  // Each toggle is named for its field, so a screen reader can tell them
  // apart, and its state is in `aria-expanded` alone: a name that also flipped
  // would announce the change twice.
  it('names each toggle for its field and announces its state once', () => {
    useAppStore.setState(initial, true);
    const json = eventWithTrace({ a: '{}', 'a.b': '{}', 'a.b.c': '1' }, []);
    useAppStore.setState({
      processingResult: toViewResult({
        events: [json],
        originalRaw: '',
        eventCount: 1,
        processingSteps: [],
        inputMetadata: { index: 'main', host: '', source: '', sourcetype: '' },
      }),
    });
    const { container } = render(<FieldsTab />);
    const top = within(container).getByRole('button', { name: 'Toggle a' });
    expect(top).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(top);
    expect(top).toHaveAccessibleName('Toggle a');
    expect(top).toHaveAttribute('aria-expanded', 'true');

    // The nested toggle carries the full dotted name, not just its leaf.
    const nested = within(container).getByRole('button', { name: 'Toggle a.b' });
    expect(nested).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(nested);
    expect(nested).toHaveAccessibleName('Toggle a.b');
    expect(nested).toHaveAttribute('aria-expanded', 'true');
  });

  it('points an expanded toggle at the child rows it shows (#347)', () => {
    useAppStore.setState(initial, true);
    const json = eventWithTrace({ a: '{}', 'a.b': '{}', 'a.b.c': '1', 'a.e': '2' }, []);
    useAppStore.setState({
      processingResult: toViewResult({
        events: [json],
        originalRaw: '',
        eventCount: 1,
        processingSteps: [],
        inputMetadata: { index: 'main', host: '', source: '', sourcetype: '' },
      }),
    });
    const { container } = render(<FieldsTab />);
    const top = within(container).getByRole('button', { name: 'Toggle a' });
    // Collapsed, the child rows are not rendered, so there is nothing to point at.
    expect(top).not.toHaveAttribute('aria-controls');

    fireEvent.click(top);
    const controlled = (top.getAttribute('aria-controls') ?? '').split(' ').map((id) => document.getElementById(id));
    expect(controlled).toHaveLength(2);
    // Its immediate children, a.b and a.e — not the grandchild a.b.c.
    expect(controlled.map((row) => row?.tagName)).toEqual(['TR', 'TR']);
    expect(controlled.map((row) => row?.querySelector('[title]')?.getAttribute('title')).sort()).toEqual([
      'a.b',
      'a.e',
    ]);
  });
});

describe('FieldsTab — column resize teardown (#322)', () => {
  beforeEach(() => {
    useAppStore.setState(initial, true);
    useAppStore.setState({ processingResult: result });
  });

  it('restores the page and drops its listeners when unmounted mid-drag', () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const { container, unmount } = render(<FieldsTab />);
    fireEvent.mouseDown(within(container).getByRole('separator', { name: 'Resize Events column' }), { clientX: 100 });
    expect(document.body.style.cursor).toBe('col-resize');
    expect(document.body.style.userSelect).toBe('none');

    unmount();
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    expect(removeSpy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('mouseup', expect.any(Function));
    removeSpy.mockRestore();
  });

  it('still ends a drag on mouseup', () => {
    const { container } = render(<FieldsTab />);
    fireEvent.mouseDown(within(container).getByRole('separator', { name: 'Resize Events column' }), { clientX: 100 });
    fireEvent.mouseUp(document);
    expect(document.body.style.cursor).toBe('');
  });
});

describe('FieldsTab — windowed for wide events (#454)', () => {
  // 2,000 flat fields: the DOM holds the rows of the window, not every row.
  const wide = eventWithTrace(
    Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`f${String(i).padStart(4, '0')}`, String(i)])),
    [],
  );

  beforeEach(() => {
    useAppStore.setState(initial, true);
    useAppStore.setState({ processingResult: toViewResult({ ...raw, events: [wide] }) });
  });

  it("renders a window of rows, and reports the full size and each row's position", () => {
    const { container } = render(<FieldsTab />);
    const table = within(container).getByRole('table');
    expect(table).toHaveAttribute('aria-rowcount', '2001');
    const rows = container.querySelectorAll('tbody tr[aria-rowindex]');
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.length).toBeLessThan(200);
    // Sorted by name for a stable order: the first data row is row 2.
    fireEvent.click(within(container).getByRole('button', { name: /Field Name/ }));
    const first = container.querySelector('tbody tr[aria-rowindex]');
    expect(first).toHaveAttribute('aria-rowindex', '2');
    expect(first).toHaveTextContent('f0000');
    expect(within(container).getByText(/^2000 fields/)).toBeInTheDocument();
  });

  it('still finds a row outside the window through the search box', () => {
    const { container } = render(<FieldsTab />);
    fireEvent.change(within(container).getByRole('textbox', { name: 'Search fields' }), { target: { value: 'f1999' } });
    expect(within(container).getByText('f1999')).toBeInTheDocument();
    expect(within(container).getByRole('table')).toHaveAttribute('aria-rowcount', '2');
  });
});
