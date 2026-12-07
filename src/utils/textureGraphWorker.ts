import {
  evaluateTextureGraphRaw,
  TextureGraphCache,
  type RawChannelBuffers,
  type TextureGraphData,
} from './textureGraph';

export interface GraphWorkerRequest {
  jobId: number;
  kind: 'preview' | 'bake';
  graph: TextureGraphData;
  size: number;
  includeThumbs: boolean;
}

export interface GraphWorkerProgress {
  type: 'progress';
  jobId: number;
  percent: number;
  label: string;
}

export interface GraphWorkerResult {
  type: 'result';
  jobId: number;
  kind: 'preview' | 'bake';
  result: RawChannelBuffers;
}

export type GraphWorkerMessage = GraphWorkerProgress | GraphWorkerResult;

// Dedicated persistent LRU cache for interactive previews (never evicted by high-res bakes!)
const previewCache = new TextureGraphCache(72);

self.onmessage = (ev: MessageEvent<GraphWorkerRequest>) => {
  const { jobId, kind, graph, size, includeThumbs } = ev.data;

  const result = evaluateTextureGraphRaw(
    graph,
    size,
    includeThumbs,
    kind === 'preview' ? previewCache : undefined,
    kind === 'bake'
      ? (percent, label) => {
          const msg: GraphWorkerProgress = { type: 'progress', jobId, percent, label };
          self.postMessage(msg);
        }
      : undefined
  );

  // Collect unique ArrayBuffers for zero-copy transfer back to main thread
  const transferSet = new Set<ArrayBuffer>([
    result.albedo.buffer as ArrayBuffer,
    result.normal.buffer as ArrayBuffer,
    result.roughness.buffer as ArrayBuffer,
    result.metalness.buffer as ArrayBuffer,
    result.ao.buffer as ArrayBuffer,
    result.height.buffer as ArrayBuffer,
    result.emissive.buffer as ArrayBuffer,
  ]);
  for (const thumb of Object.values(result.nodeThumbs)) {
    transferSet.add(thumb.buffer as ArrayBuffer);
  }

  const msg: GraphWorkerResult = { type: 'result', jobId, kind, result };
  (self as unknown as Worker).postMessage(msg, Array.from(transferSet));
};

