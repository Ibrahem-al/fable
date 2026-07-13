/**
 * Canvas edge rendering — OWNER: W5d canvas. Draws all edges as curved cubic
 * beziers in an SVG overlay (board coordinates; the parent world layer supplies
 * the pan/zoom transform), with default/explicit side anchors, arrowheads per
 * the JSON Canvas end defaults, a fat invisible hit-path for easy selection,
 * and HTML labels. Stroke/arrow/label sizes are counter-scaled by 1/scale so
 * they stay a constant size on screen at any zoom.
 */
import { canvasColorToCss, edgeEnds } from './canvas-format';
import type { CanvasData, CanvasEdge } from './canvas-format';
import { arrowPoints, resolveEdge } from './board';
import type { EdgeGeometry } from './board';

export interface PendingEdge {
  path: string;
  toArrow: { point: { x: number; y: number }; side: 'top' | 'right' | 'bottom' | 'left' };
}

export function EdgeLayer({
  data,
  scale,
  selected,
  onEdgePointerDown,
  pending,
}: {
  data: CanvasData;
  scale: number;
  selected: ReadonlySet<string>;
  onEdgePointerDown: (id: string, e: React.PointerEvent) => void;
  pending: PendingEdge | null;
}) {
  const sw = 2 / scale;
  const hit = 18 / scale;
  const arrow = 9 / scale;
  return (
    <svg className="canvas-edges" width={0} height={0} style={{ overflow: 'visible' }}>
      {data.edges.map((edge) => {
        const geo = resolveEdge(data, edge);
        if (!geo) return null;
        const stroke = canvasColorToCss(edge.color) ?? undefined;
        const ends = edgeEnds(edge);
        const isSel = selected.has(edge.id);
        return (
          <g key={edge.id} className={`canvas-edge${isSel ? ' is-selected' : ''}`} style={stroke ? { color: stroke } : undefined}>
            <path
              className="canvas-edge-hit"
              d={geo.path}
              fill="none"
              stroke="transparent"
              strokeWidth={hit}
              onPointerDown={(e) => onEdgePointerDown(edge.id, e)}
            />
            <path className="canvas-edge-line" d={geo.path} fill="none" strokeWidth={sw} />
            {ends.toEnd === 'arrow' && (
              <polygon className="canvas-edge-arrow" points={arrowPoints(geo.b, geo.bSide, arrow)} />
            )}
            {ends.fromEnd === 'arrow' && (
              <polygon className="canvas-edge-arrow" points={arrowPoints(geo.a, geo.aSide, arrow)} />
            )}
          </g>
        );
      })}
      {pending && (
        <g className="canvas-edge is-pending">
          <path className="canvas-edge-line" d={pending.path} fill="none" strokeWidth={sw} strokeDasharray={`${6 / scale} ${4 / scale}`} />
          <polygon className="canvas-edge-arrow" points={arrowPoints(pending.toArrow.point, pending.toArrow.side, arrow)} />
        </g>
      )}
    </svg>
  );
}

/** HTML labels for edges (positioned at the curve midpoint, counter-scaled). */
export function EdgeLabels({
  data,
  scale,
  editingId,
  onStartEdit,
  onCommitLabel,
}: {
  data: CanvasData;
  scale: number;
  editingId: string | null;
  onStartEdit: (id: string) => void;
  onCommitLabel: (id: string, value: string) => void;
}) {
  return (
    <>
      {data.edges.map((edge) => {
        const geo = resolveEdge(data, edge);
        if (!geo) return null;
        if (editingId === edge.id) return <EdgeLabelEditor key={edge.id} edge={edge} geo={geo} scale={scale} onCommit={onCommitLabel} />;
        if (!edge.label) return null;
        return (
          <div
            key={edge.id}
            className="canvas-edge-label"
            style={labelStyle(geo, scale)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onStartEdit(edge.id);
            }}
          >
            {edge.label}
          </div>
        );
      })}
    </>
  );
}

function EdgeLabelEditor({
  edge,
  geo,
  scale,
  onCommit,
}: {
  edge: CanvasEdge;
  geo: EdgeGeometry;
  scale: number;
  onCommit: (id: string, value: string) => void;
}) {
  return (
    <input
      className="canvas-edge-label is-editing"
      style={labelStyle(geo, scale)}
      defaultValue={edge.label ?? ''}
      autoFocus
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => onCommit(edge.id, e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          (e.currentTarget as HTMLInputElement).value = edge.label ?? '';
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function labelStyle(geo: EdgeGeometry, scale: number): React.CSSProperties {
  return {
    left: geo.mid.x,
    top: geo.mid.y,
    transform: `translate(-50%, -50%) scale(${1 / scale})`,
  };
}
