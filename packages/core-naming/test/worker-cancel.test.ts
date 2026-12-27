import { describe, expect, it } from 'vitest';
import { handleNameWorkerRequest, resetNameWorkerState, createNameWorkerClient, generateBrandNames } from '../src/index';

describe('取名 Worker 取消契约与公司名/笔名扩展', () => {
  it('CANCEL 消息返回 CANCELLED 并记录目标 id，后续同 id 生成被丢弃', () => {
    resetNameWorkerState();
    const cancel = handleNameWorkerRequest({ id: 'c1', type: 'CANCEL', targetId: 'task-9' });
    expect(cancel.type).toBe('CANCELLED');
    expect(cancel.cancelledId).toBe('task-9');
    const res = handleNameWorkerRequest({
      id: 'task-9', type: 'GENERATE',
      payload: { surname: '张', gender: 'MALE', usefulElements: ['WOOD'] },
    });
    expect(res.type).toBe('CANCELLED');
    expect(res.payload).toBeUndefined();
  });

  it('正常 GENERATE 仍返回 RESULT，错误 payload 返回 ERROR', () => {
    resetNameWorkerState();
    const ok = handleNameWorkerRequest({ id: 't1', type: 'GENERATE', payload: { surname: '李', gender: 'FEMALE', usefulElements: [] } });
    expect(ok.type).toBe('RESULT');
    expect((ok.payload ?? []).length).toBeGreaterThan(0);
    const bad = handleNameWorkerRequest({ id: 't2', type: 'GENERATE', payload: { surname: '', gender: 'FEMALE', usefulElements: [] } });
    expect(bad.type).toBe('ERROR');
  });

  it('客户端句柄取消未完成任务时 promise 以 NAME_TASK_CANCELLED 拒绝', async () => {
    const listeners: Array<(e: { data: ReturnType<typeof handleNameWorkerRequest> }) => void> = [];
    const posted: unknown[] = [];
    const worker = {
      postMessage(m: unknown) { posted.push(m); },
      addEventListener(_t: 'message', l: (e: { data: ReturnType<typeof handleNameWorkerRequest> }) => void) { listeners.push(l); },
    };
    const client = createNameWorkerClient(worker);
    const { id, promise } = client.generate({ surname: '王', gender: 'MALE', usefulElements: [] });
    client.cancel(id);
    await expect(promise).rejects.toThrow(/NAME_TASK_CANCELLED/);
    expect(posted.some(p => (p as { type?: string }).type === 'CANCEL')).toBe(true);
    // 迟到的结果不会使已取消任务复活
    for (const l of listeners) l({ data: { id, type: 'RESULT', payload: [] } });
  });

  it('generateBrandNames 输出确定、去重且命中喜用', () => {
    const a = generateBrandNames({ prefix: '朔', mode: 'COMPANY', usefulElements: ['WOOD', 'FIRE'], count: 8 });
    const b = generateBrandNames({ prefix: '朔', mode: 'COMPANY', usefulElements: ['WOOD', 'FIRE'], count: 8 });
    expect(a.length).toBeGreaterThan(3);
    expect(a.map(x => x.name)).toEqual(b.map(x => x.name));
    expect(new Set(a.map(x => x.name)).size).toBe(a.length);
    for (const item of a) {
      expect(item.name.startsWith('朔')).toBe(true);
      expect(item.reasons.length).toBeGreaterThan(0);
    }
    const pen = generateBrandNames({ prefix: '青', mode: 'PEN_NAME', usefulElements: ['WATER'], count: 5 });
    expect(pen.length).toBeGreaterThan(0);
  });
});
