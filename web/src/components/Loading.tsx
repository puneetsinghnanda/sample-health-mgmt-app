import { Fragment, type CSSProperties, type ReactNode } from 'react';

/*
 * Skeleton loaders: grey placeholder bars in the shape of the content being loaded.
 * Each one is a polite live region (role="status", aria-busy) with a visually hidden "Loading" label;
 * the bars themselves are hidden from assistive technology. The shimmer stops under prefers-reduced-motion.
 */

const WIDTHS = ['72%', '48%', '86%', '60%', '40%', '78%', '54%', '66%'];

function Bar({ width, className, style }: { width?: string; className?: string; style?: CSSProperties }) {
  return <span className={className ? `skel ${className}` : 'skel'} style={{ width, ...style }} />;
}

function Status({ className, label = 'Loading', children }: { className?: string; label?: string; children: ReactNode }) {
  return (
    <div className={className} role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="skel-visual" aria-hidden="true">{children}</div>
    </div>
  );
}

/** A table card with its real column headers and rows of placeholder bars. */
export function SkeletonTable({ columns, rows = 8 }: { columns: string[]; rows?: number }) {
  return (
    <div className="table-wrap skel-table" role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div className="table-scroll" aria-hidden="true">
        <SkeletonRows columns={columns} rows={rows} />
      </div>
    </div>
  );
}

/** Dashboard: the two stat-tile groups and the "Next appointments" card. */
export function SkeletonDashboard({ columns }: { columns: string[] }) {
  const tile = (key: number) => (
    <div className="tile skel-tile" key={key}>
      <Bar width={WIDTHS[key % WIDTHS.length]} />
      <Bar className="skel-value" />
    </div>
  );
  return (
    <Status className="skel-dash">
      <div className="tile-groups">
        <div className="tile-group tile-group-3">
          <Bar className="skel-small" width="64px" />
          <div className="tiles">{[0, 1, 2].map(tile)}</div>
        </div>
        <div className="tile-group tile-group-4">
          <Bar className="skel-small" width="80px" />
          <div className="tiles">{[3, 4, 5, 6].map(tile)}</div>
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <Bar className="skel-heading" width="160px" />
        </div>
        <div className="card-body">
          <div className="table-wrap">
            <div className="table-scroll">
              <SkeletonRows columns={columns} rows={5} />
            </div>
          </div>
        </div>
      </div>
    </Status>
  );
}

function SkeletonRows({ columns, rows }: { columns: string[]; rows: number }) {
  return (
    <table>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rows }, (_, r) => (
          <tr key={r}>
            {columns.map((c, i) => (
              <td key={c}>
                <Bar width={WIDTHS[(r + i * 3) % WIDTHS.length]} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Details({ rows }: { rows: number }) {
  return (
    <dl className="details skel-details">
      {Array.from({ length: rows }, (_, i) => (
        <Fragment key={i}>
          <dt><Bar width={['96px', '72px', '120px'][i % 3]} /></dt>
          <dd><Bar width={WIDTHS[(i * 2 + 1) % WIDTHS.length]} /></dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Detail pages: title and actions, then the main card's sections of label/value pairs. */
export function SkeletonDetail({ sections = [6, 4], actions = 2 }: { sections?: number[]; actions?: number }) {
  return (
    <Status>
      <div className="page-head">
        <Bar className="skel-title" width="260px" />
        {actions > 0 && (
          <div className="actions">
            {Array.from({ length: actions }, (_, i) => <Bar className="skel-button" key={i} />)}
          </div>
        )}
      </div>
      <div className="card">
        {sections.map((rows, s) => (
          <div className="card-section" key={s}>
            {s > 0 && <Bar className="skel-heading" width="140px" />}
            <Details rows={rows} />
          </div>
        ))}
      </div>
    </Status>
  );
}

/** Form pages: title, then the form card with labelled 40px fields and the action buttons. */
export function SkeletonForm({ fields = 6 }: { fields?: number }) {
  return (
    <Status>
      <Bar className="skel-title" width="220px" />
      <div className="form card card-pad">
        {Array.from({ length: fields }, (_, i) => (
          <div className="field" key={i}>
            <Bar width={['80px', '112px', '64px', '96px'][i % 4]} />
            <Bar className="skel-input" />
          </div>
        ))}
        <div className="actions skel-actions">
          <Bar className="skel-button" />
          <Bar className="skel-button" />
        </div>
      </div>
    </Status>
  );
}
