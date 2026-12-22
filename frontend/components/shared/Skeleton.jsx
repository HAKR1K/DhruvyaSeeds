import React from "react";

// Placeholder shapes for content that is still loading. They keep the page layout steady
// so the screen does not jump when the real data arrives.
export function SkeletonLines({ lines = 3, label }) {
  return (
    <div className="skeleton-block" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className="skeleton skeleton-line" style={{ width: `${88 - (index % 3) * 14}%` }} />
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 8, label }) {
  return (
    <div className="skeleton-card-grid" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton skeleton-card" />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 6, columns = 6, label }) {
  return (
    <div className="table-wrap" role="status" aria-busy="true" aria-label={label}>
      <table className="skeleton-table">
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            <tr key={row}>
              {Array.from({ length: columns }, (_, column) => (
                <td key={column}>
                  <div className="skeleton" style={{ width: `${70 - ((row + column) % 4) * 10}%` }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SkeletonTitle() {
  return <div className="skeleton skeleton-title" aria-hidden="true" />;
}
