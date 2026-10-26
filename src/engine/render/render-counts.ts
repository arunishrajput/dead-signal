/**
 * This frame's draws split by where they came from (P8.1). The post pipeline times its scene pass
 * (geometry and the shadow maps drawn inside it); what else the frame drew is full-screen post
 * passes. PRD §6.1's draw-call budgets apply to the scene's share: each post pass is one quad.
 */
export type RenderCounts = {
  /** Draw calls and triangles of the last scene pass (shadow maps included). */
  sceneDrawCalls: number;
  sceneTriangles: number;
  /** Whether a scene pass has been counted yet (until then, read `renderer.info` whole). */
  counted: boolean;
};

export const renderCounts: RenderCounts = { sceneDrawCalls: 0, sceneTriangles: 0, counted: false };
