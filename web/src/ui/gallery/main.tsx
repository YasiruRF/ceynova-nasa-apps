import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens.css';
import '../components/components.css';
import { Alert, Chip, Hud, HelpChip, MetricCard, MockBadge, Panel, SourceTag, TimeRemainingChip } from '../components';
import { PanelManager, usePanelManager, type PanelConfig } from '../PanelManager';

const DEMO_PANELS: PanelConfig[] = [
  { id: 'site', title: 'Site', defaultPosition: { x: 24, y: 80 } },
  { id: 'metrics', title: 'Metrics', defaultPosition: { x: 368, y: 80 } },
  { id: 'method', title: 'Method', defaultPosition: { x: 24, y: 260 }, defaultCollapsed: true },
];

function PanelManagerPreview() {
  const controller = usePanelManager({ panels: DEMO_PANELS, reservedBottom: 72 });
  return (
    <>
      <PanelManager
        controller={controller}
        items={[
          {
            id: 'site',
            content: <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Drag by header, tap to bring to front.</p>,
          },
          {
            id: 'metrics',
            content: <MetricCard label="Sun above terrain horizon" value="12.4" unit="days" source="derived" />,
          },
          {
            id: 'method',
            content: <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Mock method panel. Resize below 640 px for bottom sheet.</p>,
          },
        ]}
      />
      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          height: 72,
          background: 'var(--surface-elevated)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10,
        }}
      >
        <span className="cn-hud">Mock scrubber zone (72 px) — never trapped</span>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ margin: '0 0 32px' }}>
      <p className="cn-hud" style={{ margin: '0 0 12px' }}>{title}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>{children}</div>
    </section>
  );
}

function Gallery() {
  const [collapsed, setCollapsed] = useState(false);
  const [showManager, setShowManager] = useState(false);
  return (
    <main style={{ padding: '24px 24px 96px', maxWidth: 960 }}>
      <h1 style={{ fontWeight: 200, fontSize: 'var(--text-wordmark)', letterSpacing: 'var(--tracking-wordmark)', margin: '0 0 8px' }}>
        CEYNOVA
      </h1>
      <p className="cn-hud" style={{ margin: '0 0 32px' }}>Component gallery · mock values, not real data</p>

      <Section title="Panel">
        <div style={{ width: 'min(100%, 360px)' }}>
          <Panel title="Site" collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)}>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Panel body. Tap the control to collapse.</p>
          </Panel>
        </div>
      </Section>

      <Section title="Chips">
        <Chip>Both Sun and Earth visible</Chip>
        <Chip onClick={() => undefined}>Button chip</Chip>
        <HelpChip label="What does marginal mean?" />
      </Section>

      <Section title="Source tags">
        <SourceTag source="nasa" />
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
        <MockBadge />
      </Section>

      <Section title="Metric cards (mock)">
        <MetricCard label="Sun above terrain horizon" value="12.4" unit="days" range="range 11.8 to 13.1" source="derived" />
        <MetricCard label="Margin" value="0.5" unit="deg" source="assumption" />
        <MetricCard label="Kernel" value="DE440" source="nasa" />
      </Section>

      <Section title="Clear / marginal / blocked">
        <span><span className="cn-swatch cn-swatch--clear" /> clear</span>
        <span><span className="cn-swatch cn-hatch cn-swatch--sun" /> marginal, Sun</span>
        <span><span className="cn-swatch cn-hatch cn-swatch--earth" /> marginal, Earth</span>
        <span><span className="cn-swatch cn-swatch--blocked" /> blocked</span>
      </Section>

      <Section title="HUD text">
        <Hud>Lat −89.5° · Lon 0.0°</Hud>
      </Section>

      <Section title="Red alert and time-remaining chip">
        <Alert>Mock alert text</Alert>
        <TimeRemainingChip>2 d 4 h left</TimeRemainingChip>
      </Section>

      <Section title="Panel manager (T3.2)">
        <Chip onClick={() => setShowManager((v) => !v)}>
          {showManager ? 'Hide floating panels' : 'Show floating panels'}
        </Chip>
      </Section>
      {showManager && <PanelManagerPreview />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
