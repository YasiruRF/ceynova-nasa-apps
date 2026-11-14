import './components.css';

export type Source = 'nasa' | 'derived' | 'assumption';

export const SOURCE_LABEL: Record<Source, string> = {
  nasa: 'NASA data',
  derived: 'Derived',
  assumption: 'Assumption',
};

export function SourceTag({ source }: { source: Source }) {
  return <span className={`cn-tag cn-tag--${source}`}>{SOURCE_LABEL[source]}</span>;
}
