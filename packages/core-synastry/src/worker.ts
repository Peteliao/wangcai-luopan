import { computeSynastry } from './compute';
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

export function resetSynastryWorkerState(): void {
  cancelledIds.clear();
}

/** 纯函数 Worker 处理器（可独立测试，不依赖真实 Worker 环境） */
export function handleSynastryWorkerRequest(req: SynastryWorkerRequest): SynastryWorkerResponse {
  const id = req && typeof req.id === 'string' ? req.id : '';
  try {
    if (!req || (req.type !== 'COMPUTE' && req.type !== 'SCAN_DATES' && req.type !== 'CANCEL')) {
      return { id, type: 'ERROR', error: 'UNSUPPORTED_REQUEST_TYPE' };
    }
    if (req.type === 'CANCEL') {
      const target = req.targetId ?? req.id;
      if (req.targetId) cancelledIds.add(req.targetId);
      return { id, type: 'CANCELLED', cancelledId: target };
    }
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    if (req.type === 'COMPUTE') {
      const result = computeSynastry(req.payload.input, {
        fromYear: req.payload.fromYear,
        yearsAhead: req.payload.yearsAhead,
      });
      if (cancelledIds.has(id)) {
        cancelledIds.delete(id);
        return { id, type: 'CANCELLED', cancelledId: id };
      }
      return { id, type: 'RESULT', result };
    }
    // SCAN_DATES
    const { input, fromDate, toDate, limit } = req.payload;
    const base = computeSynastry(input, { yearsAhead: 10 });
    // 复用已解析双方盘面进行扫描（scanCandidateDates 需要 resolved 人物）
    const dates = scanFromResult(base, fromDate, toDate, limit);
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    return { id, type: 'SCAN_RESULT', dates };
  } catch (err) {
    return { id, type: 'ERROR', error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' };
  }
}

import { scanCandidateDates } from './naming';
function scanFromResult(result: SynastryResult, fromDate: string, toDate: string, limit?: number): CandidateDate[] {
  return scanCandidateDates(result.resolvedA, result.resolvedB, fromDate, toDate, limit ?? 12);
}
