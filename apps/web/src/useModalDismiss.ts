import { useEffect, useRef } from 'react';

interface ScrollLockSnapshot {
  overflow: string;
  position: string;
  top: string;
  width: string;
  paddingRight: string;
  scrollY: number;
}

let lockCount = 0;
let snapshot: ScrollLockSnapshot | null = null;

/** 弹窗通用交互：Esc 关闭 + iOS Safari 可靠的背景滚动锁定与位置恢复 */
export function useModalDismiss(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);

    if (lockCount === 0) {
      const body = document.body;
      const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      snapshot = {
        overflow: body.style.overflow,
        position: body.style.position,
        top: body.style.top,
        width: body.style.width,
        paddingRight: body.style.paddingRight,
        scrollY: window.scrollY,
      };
      body.style.overflow = 'hidden';
      body.style.position = 'fixed';
      body.style.top = `-${snapshot.scrollY}px`;
      body.style.width = '100%';
      if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
    }
    lockCount += 1;

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0 && snapshot) {
        const body = document.body;
        const restoreY = snapshot.scrollY;
        body.style.overflow = snapshot.overflow;
        body.style.position = snapshot.position;
        body.style.top = snapshot.top;
        body.style.width = snapshot.width;
        body.style.paddingRight = snapshot.paddingRight;
        snapshot = null;
        window.scrollTo(0, restoreY);
      }
    };
  }, [open]);
}
