import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClock } from '../core/clock';
import { defaultPlanner } from '../core/planner';
import { EXAMPLE_PROFILES } from '../core/scoring';
import type { ComputeFn, ScienceStore } from '../data/science';
import { createScienceStore } from '../data/science';
import { useScience } from '../data/scienceClient';
import type { Site } from '../core/types';
import { Compare } from './Compare/Compare';
import { DelayExplorer } from './DelayExplorer/DelayExplorer';
import { Challenges } from './Challenges/Challenges';
import { FindSites } from './FindSites/FindSites';
import { MissionPlanner } from './MissionPlanner/MissionPlanner';
import { WhereToLand } from './MissionPlanner/WhereToLand';
import { profileOutcomes } from './SitePicker/outcomes';

vi.mock('../data/scienceClient', () => ({ useScience: vi.fn() }));
const startMs = Date.UTC(2026, 0, 1);
const site: Site = { id: 'fixture', name: 'Fixture', latDeg: 0, lonDegEast: 0, tier: 'geometric',
  category: '', coordKind: '', coordSource: 'synthetic', coordNote: '', verified: false };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
function makeStore(compute: ComputeFn) {
  const science = createScienceStore({ compute, fetchHorizonJson: async () => null });
  science.setSites([site]); vi.mocked(useScience).mockReturnValue(science); return science;
}

describe('existing scenario panels retain selected class and explicit failures', () => {
  it('propagates large-class selection through Compare/delay, challenges, planner and pin outcomes', async () => {
    const compute = vi.fn<ComputeFn>(async (s) => ({ intervals: [],
      gaps: [{ startMs: s.startMs, endMs: s.startMs + s.durationMs, reason: 'ephemeris_gap' }] }));
    const science = makeStore(compute);
    const clock = createClock({ windowStartMs: startMs, windowEndMs: startMs + 86400000 });
    const plan = { ...defaultPlanner(startMs), siteId: site.id, includeFlat: true };
    try {
      renderToStaticMarkup(createElement(Compare, { clock, sites: [site], siteA: site, startMs, mock: false, landerClass: 'large' }));
      renderToStaticMarkup(createElement(Challenges, { site, startMs, science, landerClass: 'large' }));
      renderToStaticMarkup(createElement(MissionPlanner, { plan, onPlan: () => {}, sites: [site], clock,
        sitePanel: null, onLoadWindow: () => {}, loadedStartMs: startMs, permalink: () => '', landerClass: 'large' }));
      profileOutcomes([site], EXAMPLE_PROFILES[0], startMs, science, 'large');
      await settle();
      expect(compute.mock.calls.length).toBeGreaterThan(0);
      for (const [scenario, horizon, , observer] of compute.mock.calls) {
        expect(scenario.landerClass).toBe('large');
        expect(horizon.landerClass).toBe('large');
        expect(observer.observerHeightM).toBe(5);
      }
    } finally { clock.dispose(); }
  });
  it('shows computation errors/retry rather than perpetual computing in Compare, delay, challenges and planner picks', async () => {
    const science = makeStore(async () => { throw Error('fixture offline'); });
    const clock = createClock({ windowStartMs: startMs, windowEndMs: startMs + 86400000 });
    const plan = { ...defaultPlanner(startMs), siteId: site.id, includeFlat: true };
    const renderers = [
      () => renderToStaticMarkup(createElement(Compare, { clock, sites: [site], siteA: site, startMs, mock: false, landerClass: 'large' })),
      () => renderToStaticMarkup(createElement(DelayExplorer, { site, startMs, durationMs: 86400000, shiftDays: 0, onShift: () => {}, landerClass: 'large' })),
      () => renderToStaticMarkup(createElement(Challenges, { site, startMs, science, landerClass: 'large' })),
      () => renderToStaticMarkup(createElement(WhereToLand, { plan, sites: [site], landerClass: 'large', onTarget: () => {},
        onShow: () => {}, onOutcomes: () => {}, onEdit: () => {} })),
    ];
    try {
      for (const render of renderers) render();
      await settle();
      for (const render of renderers) {
        const markup = render();
        expect(markup).toContain('fixture offline');
        expect(markup).toContain('Retry');
        expect(markup).not.toMatch(/Computing intervals|Computing a year|Checking sites:/);
      }
    } finally { clock.dispose(); }
  });
  it('labels incomplete profile outcomes as unavailable instead of leaving them computing', async () => {
    const science: ScienceStore = makeStore(async (s) => ({ intervals: [],
      gaps: [{ startMs: s.startMs, endMs: s.startMs + s.durationMs, reason: 'ephemeris_gap' }] }));
    const render = () => renderToStaticMarkup(createElement(FindSites, { sites: [site], selectedId: site.id,
      onSelect: () => {}, mode: 'planner', onMode: () => {}, profileId: EXAMPLE_PROFILES[0].id,
      onProfile: () => {}, outcomes: {}, windowStartMs: startMs, challenges: { science, startMs, landerClass: 'large' } }));
    render(); await settle();
    expect(render()).toContain('incomplete coverage; full-window outcome unavailable');
    expect(render()).not.toContain('Computing 1 more');
  });
});
