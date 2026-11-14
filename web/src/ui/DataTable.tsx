import { useId, useState, type ReactNode } from 'react';
import './workspace.css';

export interface DataTableProps {
  caption: string;
  columns: string[];
  rows: ReactNode[][];
  /** Text on the toggle button when the table is closed. */
  label?: string;
  onChange?: (open: boolean) => void;
}

/**
 * The table view that stands beside every chart (web/CLAUDE.md rule 6). It opens with a height
 * transition and keeps its content mounted, so the toggle never loses scroll position.
 */
export function DataTable({ caption, columns, rows, label = 'Show as table', onChange }: DataTableProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="ws-stack" style={{ gap: 6 }}>
      <button
        type="button"
        className="ws-toggle"
        aria-pressed={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          onChange?.(!open);
        }}
        style={{ alignSelf: 'flex-start' }}
      >
        {open ? 'Hide table' : label}
      </button>
      <div id={id} className="ws-table-wrap" data-open={open} aria-hidden={!open}>
        <div className="ws-table">
          <table>
            <caption>{caption}</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
