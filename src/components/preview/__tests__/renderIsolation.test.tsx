// @vitest-environment jsdom
// ---------------------------------------------------------------------------
// renderIsolation.test.tsx
// Typing into an editor must not re-render the whole output, and hovering a
// field must not re-render every event card (#424). These count renders of a
// child to hold both down.
// ---------------------------------------------------------------------------

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import type { SplunkEvent } from 'propslab-engine';
import { PreviewPanel } from '../PreviewPanel';
import type { EnrichedEvent } from '../enrichEvents';
import { HighlightedTab } from '../tabs/HighlightedTab';
import { useAppStore } from '../../../store/useAppStore';
import { toViewResult } from '../../../utils/viewResult';
import { makeEvent } from '../../../test/makeEvent';

const renders = vi.hoisted(() => ({ schemas: 0, card: 0 }));

vi.mock('../tabs/SchemasTab', () => ({
  SchemasTab: () => {
    renders.schemas++;
    return <p>schemas tab</p>;
  },
}));

vi.mock('../tabs/shared/FieldEventCard', async (importOriginal) => {
  const real = await importOriginal<typeof import('../tabs/shared/FieldEventCard')>();
  return {
    FieldEventCard: (props: ComponentProps<typeof real.FieldEventCard>) => {
      renders.card++;
      return createElement(real.FieldEventCard, props);
    },
  };
});

const initial = useAppStore.getState();

function eventWithFields(raw: string, fields: Record<string, string>): SplunkEvent {
  return makeEvent(raw, {
    fields,
    processingTrace: [
      { processor: 'EXTRACT-kv', phase: 'search-time', description: '', fieldsAdded: Object.keys(fields) },
    ],
  });
}

beforeEach(() => {
  useAppStore.setState(initial, true);
  renders.schemas = 0;
  renders.card = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PreviewPanel render isolation', () => {
  it('does not re-render the active tab while the inputs are typed into or a run is in flight', async () => {
    const result = toViewResult({
      events: [eventWithFields('a=1', { a: '1' })],
      originalRaw: 'a=1',
      eventCount: 1,
      processingSteps: [],
      inputMetadata: initial.metadata,
    });
    useAppStore.setState({ activeOutputTab: 'schemas', processingResult: result });
    render(<PreviewPanel />);
    // The tab is its own chunk (#566), so it mounts once that has loaded.
    expect(await screen.findByText('schemas tab')).toBeInTheDocument();
    const before = renders.schemas;

    const { setPropsConf, setTransformsConf, setRawData, setIsProcessing } = useAppStore.getState();
    act(() => {
      for (const ch of '[st]\nEXTRACT-a = (?<a>\\d)') setPropsConf(useAppStore.getState().propsConf + ch);
    });
    act(() => setTransformsConf('[t]'));
    act(() => setRawData('a=2'));
    act(() => setIsProcessing(true));
    act(() => setIsProcessing(false));

    expect(renders.schemas).toBe(before);
  });
});

describe('HighlightedTab hover', () => {
  it('restyles the spans without re-rendering any card', () => {
    const items: EnrichedEvent[] = [
      eventWithFields('user=alice action=login', { user: 'alice', action: 'login' }),
      eventWithFields('user=bob action=logout', { user: 'bob', action: 'logout' }),
    ].map((event) => ({
      event,
      searchText: event._raw.toLowerCase(),
      originalRaw: event._raw,
      hasChanges: false,
      hasMetadataChanges: false,
      isDropped: false,
    }));

    render(<HighlightedTab items={items} allEvents={items} currentPage={1} eventsPerPage={10} />);
    const before = renders.card;
    expect(before).toBeGreaterThan(0);

    const alice = screen.getByText('alice');
    const login = screen.getByText('login');
    fireEvent.mouseEnter(alice);
    expect(login).toHaveStyle({ opacity: '0.2' });
    expect(alice).toHaveStyle({ opacity: '1' });
    fireEvent.mouseLeave(alice);
    expect(login).toHaveStyle({ opacity: '1' });

    expect(renders.card).toBe(before);

    // A pin changes which rows show, so that does re-render.
    fireEvent.click(alice);
    expect(screen.getByText('bob')).toHaveStyle({ opacity: '1' });
    expect(screen.getByText('logout')).toHaveStyle({ opacity: '0.2' });
  });
});
