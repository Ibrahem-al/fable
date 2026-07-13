/**
 * d3-force simulation setup — OWNER: W5b graph.
 *
 * Maps the Forces panel (center/repel/link strength + link distance) onto
 * d3-force. The simulation is driven manually from the render loop (tick inside
 * rAF) so React never enters the hot path — see graph-view.tsx.
 */
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';
import type { Simulation, SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import type { GraphNodeKind } from './graph-data';
import type { GraphSettings } from './graph-json';

export interface PhysNode extends SimulationNodeDatum {
  id: string;
  kind: GraphNodeKind;
  label: string;
  weight: number;
  /** Total incident edges — drives render radius. */
  degree: number;
  /** Cached world-space radius (recomputed when node size / degree changes). */
  radius: number;
  /** Color-group hex (e.g. "#c953a0"); undefined => paint by kind. */
  color?: string;
}

export interface PhysLink extends SimulationLinkDatum<PhysNode> {
  source: string | PhysNode;
  target: string | PhysNode;
}

export type GraphSimulation = Simulation<PhysNode, PhysLink>;

const BASE_RADIUS: Record<GraphNodeKind, number> = {
  note: 4,
  tag: 3.4,
  attachment: 3.6,
  unresolved: 3,
};

/** World-space node radius from its degree and the Node-size multiplier. */
export function nodeRadius(kind: GraphNodeKind, degree: number, nodeSizeMultiplier: number): number {
  const base = BASE_RADIUS[kind];
  return base * (1 + 0.9 * Math.sqrt(degree)) * nodeSizeMultiplier;
}

// Force-scaling constants (slider value -> d3 units). Tuned by browser QA.
const CHARGE_K = 24; // repelStrength -> -charge
const CHARGE_DISTANCE_MAX = 800;
const GRAVITY_K = 0.09; // centerStrength -> forceX/Y strength

/** Create a simulation with all forces configured from `settings`. */
export function createSimulation(nodes: PhysNode[], links: PhysLink[], settings: GraphSettings): GraphSimulation {
  const sim = forceSimulation<PhysNode, PhysLink>(nodes)
    .force('link', forceLink<PhysNode, PhysLink>(links).id((d) => d.id))
    .force('charge', forceManyBody<PhysNode>())
    .force('center', forceCenter<PhysNode>(0, 0))
    .force('x', forceX<PhysNode>(0))
    .force('y', forceY<PhysNode>(0))
    .force('collide', forceCollide<PhysNode>((d) => d.radius + 2))
    .velocityDecay(0.35);
  applyForceSettings(sim, settings);
  return sim;
}

/** Swap the link set on the simulation's link force (resolves source/target ids). */
export function setSimulationLinks(sim: GraphSimulation, links: PhysLink[]): void {
  const link = sim.force('link') as ReturnType<typeof forceLink<PhysNode, PhysLink>> | undefined;
  link?.links(links);
}

/** Re-apply the Forces-panel values to an existing simulation (no restart). */
export function applyForceSettings(sim: GraphSimulation, settings: GraphSettings): void {
  const charge = sim.force('charge') as ReturnType<typeof forceManyBody<PhysNode>> | undefined;
  charge?.strength(-settings.repelStrength * CHARGE_K).distanceMax(CHARGE_DISTANCE_MAX);

  const link = sim.force('link') as ReturnType<typeof forceLink<PhysNode, PhysLink>> | undefined;
  if (link) {
    link
      .distance(settings.linkDistance)
      .strength((l) => {
        const s = l.source as PhysNode;
        const t = l.target as PhysNode;
        const min = Math.min(s.degree || 1, t.degree || 1);
        return settings.linkStrength / (1 + min);
      });
  }

  const fx = sim.force('x') as ReturnType<typeof forceX<PhysNode>> | undefined;
  const fy = sim.force('y') as ReturnType<typeof forceY<PhysNode>> | undefined;
  fx?.strength(settings.centerStrength * GRAVITY_K);
  fy?.strength(settings.centerStrength * GRAVITY_K);
}
