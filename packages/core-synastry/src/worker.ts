import { computeSynastry } from './compute';
import { DEFAULT_SHARED_CONFIG, resolveSynastryPerson } from './resolve-person';
import { scanCandidateDates } from './naming';
import type { CoupleInput, SynastryResult, CandidateDate } from './types';

export interface SynastryWorkerComputeRequest {
  id: string;
  type: 'COMPUTE';
  payload: { input: CoupleInput; fromYear?: number; yearsAhead?: number };
}

export interface SynastryWorkerScanRequest {
  id: string;
  type: 'SCAN_DATES';
  payload: { input: CoupleInput; fromDate: string; toDate: string; limit?: number };
}

export interface SynastryWorkerCancelRequest {
  id: string;
  type: 'CANCEL';
  targetId?: string;
}

export type SynastryWorkerRequest =
  | SynastryWorkerComputeRequest
  | SynastryWorkerScanRequest
  | SynastryWorkerCancelRequest;

export interface SynastryWorkerResponse {
  id: string;
  type: 'RESULT' | 'SCAN_RESULT' | 'ERROR' | 'CANCELLED';
  result?: SynastryResult;
  dates?: CandidateDate[];
  error?: string;
  cancelledId?: string;
}

const cancelledIds = new Set<string>();
let seq = 0;
/** 无 targetId 的 CANCEL 会将其之前到达的所有任务标记为取消 */
let cancelBeforeSeq = 0;

export function resetSynastryWorkerState(): void {
  cancelledIds.clear();
  seq = 0;
  cancelBeforeSeq = 0;
}

/** 供队列/测试查询某顺序号的任务是否已被取消 */
export function isCancelledByState(id: string, order: number): boolean {
  if (cancelledIds.has(id)) {
    cancelledIds.delete(id);
    return true;
  }
  return order < cancelBeforeSeq;
}

/** 纯函数 Worker 处理器（可独立测试，不依赖真实 Worker 环境） */
export function handleSynastryWorkerRequest(req: SynastryWorkerRequest): SynastryWorkerResponse {
  const order = ++seq;
  const id = req && typeof req.id === 'string' ? req.id : '';
  try {
    if (!req || (req.type !== 'COMPUTE' && req.type !== 'SCAN_DATES' && req.type !== 'CANCEL')) {
      return { id, type: 'ERROR', error: 'UNSUPPORTED_REQUEST_TYPE' };
    }
    const isCancelled = (): boolean => isCancelledByState(id, order);
    if (req.type === 'CANCEL') {
      if (req.targetId) {
        cancelledIds.add(req.targetId);
        return { id, type: 'CANCELLED', cancelledId: req.targetId };
      }
      cancelBeforeSeq = order;
      return { id, type: 'CANCELLED', cancelledId: 'ALL' };
    }
    if (isCancelled()) {
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    if (req.type === 'COMPUTE') {
      const result = computeSynastry(req.payload.input, {
        fromYear: req.payload.fromYear,
        yearsAhead: req.payload.yearsAhead,
      });
      if (isCancelled()) {
        return { id, type: 'CANCELLED', cancelledId: id };
      }
      return { id, type: 'RESULT', result };
    }
    // SCAN_DATES：直接解析双方盘面，跳过紫微/飞星/周期/画像冗余计算
    const { input, fromDate, toDate, limit } = req.payload;
    const shared = { ...DEFAULT_SHARED_CONFIG, ...input.sharedConfig };
    const resolvedA = resolveSynastryPerson('A', input.personA, shared);
    const resolvedB = resolveSynastryPerson('B', input.personB, shared);
    if (resolvedA.error) throw new Error(`PERSON_A_ERROR: ${resolvedA.error}`);
    if (resolvedB.error) throw new Error(`PERSON_B_ERROR: ${resolvedB.error}`);
    const dates = scanCandidateDates(resolvedA, resolvedB, fromDate, toDate, limit ?? 12);
    if (isCancelled()) {
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    return { id, type: 'SCAN_RESULT', dates };
  } catch (err) {
    return { id, type: 'ERROR', error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' };
  }
}
