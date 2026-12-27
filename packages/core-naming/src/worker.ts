import { generateNames, type GenerateNamesOptions, type NameCandidate } from './generator';

export interface NameWorkerGenerateRequest {
  id: string;
  type: 'GENERATE';
  payload: GenerateNamesOptions;
}

export interface NameWorkerCancelRequest {
  id: string;
  type: 'CANCEL';
  /** 要取消的任务 id；缺省时取消全部未完成任务 */
  targetId?: string;
}

export type NameWorkerRequest = NameWorkerGenerateRequest | NameWorkerCancelRequest;

export interface NameWorkerResponse {
  id: string;
  type: 'RESULT' | 'ERROR' | 'CANCELLED';
  payload?: NameCandidate[];
  error?: string;
  cancelledId?: string;
}

const MAX_CANCELLED_IDS = 200;
const cancelledIds = new Set<string>();
const activeIds = new Set<string>();

/** 容量有界的取消记录（FIFO 保留最近 200 条，防止长会话内存泄漏） */
function markCancelled(id: string): void {
  if (cancelledIds.has(id)) return;
  if (cancelledIds.size >= MAX_CANCELLED_IDS) {
    const oldest = cancelledIds.values().next().value;
    if (oldest !== undefined) cancelledIds.delete(oldest);
  }
  cancelledIds.add(id);
}

export function isNameTaskCancelled(id: string): boolean {
  return cancelledIds.has(id);
}

export function pendingNameWorkerTasks(): string[] {
  return [...activeIds];
}

/** 仅用于测试清理 */
export function resetNameWorkerState(): void {
  cancelledIds.clear();
  activeIds.clear();
}

/** 处理一条 Worker 消息（可独立测试，不依赖 Worker 运行环境） */
export function handleNameWorkerRequest(req: NameWorkerRequest): NameWorkerResponse {
  const id = req && typeof req.id === 'string' ? req.id : '';
  try {
    if (!req || (req.type !== 'GENERATE' && req.type !== 'CANCEL')) {
      return { id, type: 'ERROR', error: 'UNSUPPORTED_REQUEST_TYPE' };
    }
    if (req.type === 'CANCEL') {
      if (req.targetId) {
        markCancelled(req.targetId);
        activeIds.delete(req.targetId);
        return { id, type: 'CANCELLED', cancelledId: req.targetId };
      }
      // 无 targetId：取消全部未完成任务
      const targets = [...activeIds];
      for (const t of targets) markCancelled(t);
      activeIds.clear();
      return { id, type: 'CANCELLED', cancelledId: targets.length ? targets.join(',') : 'ALL' };
    }
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      activeIds.delete(id);
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    const payload = req.payload;
    if (!payload || typeof payload.surname !== 'string' || payload.surname.trim() === '') {
      return { id, type: 'ERROR', error: 'INVALID_PAYLOAD: 缺少姓氏' };
    }
    activeIds.add(id);
    // 喜用神缺失时按空数组处理（严禁“缺什么补什么”，只做音律与五格排序）
    const normalized = { ...payload, usefulElements: Array.isArray(payload.usefulElements) ? payload.usefulElements : [] };
    const result = generateNames(normalized);
    activeIds.delete(id);
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      return { id, type: 'CANCELLED', cancelledId: id };
    }
    return { id, type: 'RESULT', payload: result };
  } catch (err) {
    activeIds.delete(id);
    return {
      id,
      type: 'ERROR',
      error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
    };
  }
}

/**
 * 客户端侧 Worker 任务句柄：强类型消息协议 + 任务取消 ID。
 * 真实浏览器中通过 new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) 创建。
 */
export interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: NameWorkerResponse }) => void): void;
  terminate?(): void;
}

export function createNameWorkerClient(worker: WorkerLike) {
  let seq = 0;
  const pending = new Map<string, { resolve: (c: NameCandidate[]) => void; reject: (e: Error) => void }>();
  worker.addEventListener('message', (event) => {
    const res = event.data;
    const task = pending.get(res.id);
    if (!task) return;
    pending.delete(res.id);
    if (res.type === 'RESULT') task.resolve(res.payload ?? []);
    else if (res.type === 'CANCELLED') task.reject(new Error('NAME_TASK_CANCELLED'));
    else task.reject(new Error(res.error ?? 'NAME_TASK_ERROR'));
  });
  return {
    generate(payload: GenerateNamesOptions): { id: string; promise: Promise<NameCandidate[]> } {
      const id = `name-${Date.now()}-${++seq}`;
      const promise = new Promise<NameCandidate[]>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, type: 'GENERATE', payload } satisfies NameWorkerGenerateRequest);
      });
      return { id, promise };
    },
    cancel(id?: string): void {
      worker.postMessage({ id: `cancel-${++seq}`, type: 'CANCEL', targetId: id } satisfies NameWorkerCancelRequest);
      const targets = id ? [id] : [...pending.keys()];
      for (const t of targets) {
        const task = pending.get(t);
        if (task) {
          pending.delete(t);
          task.reject(new Error('NAME_TASK_CANCELLED'));
        }
      }
    },
  };
}

/** Worker 全局作用域的最小接口（避免使用 any） */
interface WorkerScopeLike {
  postMessage?: (message: unknown) => void;
  onmessage?: ((event: { data: NameWorkerRequest }) => void) | null;
}

/**
 * 仅在真正的 Worker 环境（存在 self.postMessage）挂载消息监听，
 * 以便在 Node / vitest 下安全 import 本模块。
 */
const scope: WorkerScopeLike | undefined =
  typeof self !== 'undefined' ? (self as unknown as WorkerScopeLike) : undefined;

if (scope && typeof scope.postMessage === 'function') {
  scope.onmessage = (event: { data: NameWorkerRequest }) => {
    const response = handleNameWorkerRequest(event.data);
    scope.postMessage?.(response);
  };
}
