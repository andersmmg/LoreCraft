import type { CSSProperties } from "react";

import { colorVar } from "./colors";
import {
  anchor,
  boundsOf,
  chooseSides,
  edgeMidpoint,
  edgePath,
  intersects,
  type Point,
  type Rect,
} from "./geometry";
import { edgeEnds, type CanvasEdge, type CanvasNode, type Side } from "./model";

type EdgeDrag =
  | { kind: "connect"; from: string; side: Side; current: Point }
  | { kind: "reconnect"; edge: string; end: "from" | "to"; current: Point };

type Props = {
  edges: CanvasEdge[];
  byId: Map<string, CanvasNode>;
  visibleRect: Rect;
  selectedEdge: string | null;
  drag: EdgeDrag | null;
};

export function CanvasEdges({ edges, byId, visibleRect, selectedEdge, drag }: Props) {
  return (
    <>
      {edges.map((edge) => {
        const from = byId.get(edge.fromNode);
        const to = byId.get(edge.toNode);
        if (!from || !to) return null;
        if (!intersects(visibleRect, boundsOf([from, to])!)) return null;
        const sides = chooseSides(from, to);
        const fromSide = edge.fromSide ?? sides.from;
        const toSide = edge.toSide ?? sides.to;
        let a = anchor(from, fromSide);
        let b = anchor(to, toSide);
        if (drag?.kind === "reconnect" && drag.edge === edge.id) {
          if (drag.end === "from") a = drag.current;
          else b = drag.current;
        }
        const ends = edgeEnds(edge);
        const color = colorVar(edge.color);
        const mid = edgeMidpoint(a, fromSide, b, toSide);
        const isSelected = selectedEdge === edge.id;
        return (
          <g
            key={edge.id}
            className={`canvas-edge${isSelected ? " is-selected" : ""}`}
            style={color ? ({ "--edge-color": color } as CSSProperties) : undefined}
          >
            <path
              className="canvas-edge-hit"
              d={edgePath(a, fromSide, b, toSide)}
              data-edge-id={edge.id}
            />
            <path
              className="canvas-edge-line"
              d={edgePath(a, fromSide, b, toSide)}
              markerStart={ends.from === "arrow" ? "url(#canvas-arrow-start)" : undefined}
              markerEnd={ends.to === "arrow" ? "url(#canvas-arrow)" : undefined}
            />
            {edge.label && (
              <text
                className="canvas-edge-text"
                x={mid.x}
                y={mid.y}
                textAnchor="middle"
                dominantBaseline="middle"
                data-edge-id={edge.id}
              >
                {edge.label}
              </text>
            )}
            {isSelected && (
              <>
                <circle
                  className="canvas-edge-end"
                  cx={a.x}
                  cy={a.y}
                  r={7}
                  data-edge-end={edge.id}
                  data-end="from"
                />
                <circle
                  className="canvas-edge-end"
                  cx={b.x}
                  cy={b.y}
                  r={7}
                  data-edge-end={edge.id}
                  data-end="to"
                />
              </>
            )}
          </g>
        );
      })}
      {drag?.kind === "connect" && byId.has(drag.from) && (
        <path
          className="canvas-edge-line is-draft"
          d={edgePath(anchor(byId.get(drag.from)!, drag.side), drag.side, drag.current, null)}
          markerEnd="url(#canvas-arrow)"
        />
      )}
    </>
  );
}
