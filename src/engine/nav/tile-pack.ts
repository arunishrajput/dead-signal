/**
 * A built navmesh tile (navcat's `buildTile`: params + BV tree) as typed arrays, so the navmesh
 * worker transfers it instead of the main thread deserializing thousands of small objects
 * (a structured clone of one tile cost ~0.7 ms in Node, more than the frame's nav budget; P13.1).
 * Float64 keeps every coordinate exact, so neighbouring tiles still stitch.
 */
import type { NavMeshTile } from 'navcat';

export type PackedNavTile = {
  /** tileX, tileY, tileLayer, bounds (6), cellSize, cellHeight, walkableHeight, walkableRadius,
   * walkableClimb, BV quantization factor. */
  readonly header: Float64Array;
  readonly vertices: Float64Array;
  /** Per poly: vertex count n, n vertex indices, n neighbour codes, flags, area. */
  readonly polys: Int32Array;
  /** Per poly: verticesBase, trianglesBase, verticesCount, trianglesCount. */
  readonly detailMeshes: Int32Array;
  readonly detailVertices: Float64Array;
  readonly detailTriangles: Int32Array;
  /** Per BV node: bounds (6), index. */
  readonly bvNodes: Float64Array;
};

const HEADER = 15;
const BV_STRIDE = 7;

export function packTile(tile: NavMeshTile): PackedNavTile {
  const header = new Float64Array(HEADER);
  header.set([tile.tileX, tile.tileY, tile.tileLayer], 0);
  header.set(tile.bounds, 3);
  header.set(
    [
      tile.cellSize,
      tile.cellHeight,
      tile.walkableHeight,
      tile.walkableRadius,
      tile.walkableClimb,
      tile.bvTree.quantFactor,
    ],
    9,
  );
  let polyLength = 0;
  for (const p of tile.polys) polyLength += 3 + p.vertices.length * 2;
  const polys = new Int32Array(polyLength);
  let o = 0;
  for (const p of tile.polys) {
    const n = p.vertices.length;
    polys[o++] = n;
    for (let i = 0; i < n; i++) polys[o++] = p.vertices[i] ?? 0;
    for (let i = 0; i < n; i++) polys[o++] = p.neis[i] ?? 0;
    polys[o++] = p.flags;
    polys[o++] = p.area;
  }
  const detailMeshes = new Int32Array(tile.detailMeshes.length * 4);
  tile.detailMeshes.forEach((d, i) => {
    detailMeshes[i * 4] = d.verticesBase;
    detailMeshes[i * 4 + 1] = d.trianglesBase;
    detailMeshes[i * 4 + 2] = d.verticesCount;
    detailMeshes[i * 4 + 3] = d.trianglesCount;
  });
  const bvNodes = new Float64Array(tile.bvTree.nodes.length * BV_STRIDE);
  tile.bvTree.nodes.forEach((node, i) => {
    bvNodes.set(node.bounds, i * BV_STRIDE);
    bvNodes[i * BV_STRIDE + 6] = node.i;
  });
  return {
    header,
    vertices: Float64Array.from(tile.vertices),
    polys,
    detailMeshes,
    detailVertices: Float64Array.from(tile.detailVertices),
    detailTriangles: Int32Array.from(tile.detailTriangles),
    bvNodes,
  };
}

/** The packed tile's buffers, to transfer. */
export function packedBuffers(packed: PackedNavTile): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const a of [
    packed.header,
    packed.vertices,
    packed.polys,
    packed.detailMeshes,
    packed.detailVertices,
    packed.detailTriangles,
    packed.bvNodes,
  ]) {
    if (a.buffer instanceof ArrayBuffer) out.push(a.buffer);
  }
  return out;
}

/** Back to a navcat tile ready for `addTile` (no BV tree rebuild). */
export function unpackTile(packed: PackedNavTile): NavMeshTile {
  const h = packed.header;
  const polys: NavMeshTile['polys'] = [];
  const p = packed.polys;
  let o = 0;
  while (o < p.length) {
    const n = p[o++] ?? 0;
    const vertices = new Array<number>(n);
    const neis = new Array<number>(n);
    for (let i = 0; i < n; i++) vertices[i] = p[o++] ?? 0;
    for (let i = 0; i < n; i++) neis[i] = p[o++] ?? 0;
    const flags = p[o++] ?? 0;
    const area = p[o++] ?? 0;
    polys.push({ vertices, neis, flags, area });
  }
  const dm = packed.detailMeshes;
  const detailMeshes: NavMeshTile['detailMeshes'] = new Array(dm.length / 4);
  for (let i = 0; i < detailMeshes.length; i++) {
    detailMeshes[i] = {
      verticesBase: dm[i * 4] ?? 0,
      trianglesBase: dm[i * 4 + 1] ?? 0,
      verticesCount: dm[i * 4 + 2] ?? 0,
      trianglesCount: dm[i * 4 + 3] ?? 0,
    };
  }
  const bv = packed.bvNodes;
  const nodes: NavMeshTile['bvTree']['nodes'] = new Array(bv.length / BV_STRIDE);
  for (let i = 0; i < nodes.length; i++) {
    const b = i * BV_STRIDE;
    nodes[i] = {
      bounds: [
        bv[b] ?? 0,
        bv[b + 1] ?? 0,
        bv[b + 2] ?? 0,
        bv[b + 3] ?? 0,
        bv[b + 4] ?? 0,
        bv[b + 5] ?? 0,
      ],
      i: bv[b + 6] ?? 0,
    };
  }
  return {
    id: -1,
    sequence: -1,
    tileX: h[0] ?? 0,
    tileY: h[1] ?? 0,
    tileLayer: h[2] ?? 0,
    bounds: [h[3] ?? 0, h[4] ?? 0, h[5] ?? 0, h[6] ?? 0, h[7] ?? 0, h[8] ?? 0],
    vertices: Array.from(packed.vertices),
    detailMeshes,
    detailVertices: Array.from(packed.detailVertices),
    detailTriangles: Array.from(packed.detailTriangles),
    polys,
    polyNodes: [],
    bvTree: { nodes, quantFactor: h[14] ?? 0 },
    cellSize: h[9] ?? 0,
    cellHeight: h[10] ?? 0,
    walkableHeight: h[11] ?? 0,
    walkableRadius: h[12] ?? 0,
    walkableClimb: h[13] ?? 0,
  };
}
