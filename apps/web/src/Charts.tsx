import { useEffect, useRef, useState } from 'react';
import type { ECharts } from 'echarts';

/** 元素尺寸监听（ResizeObserver 封装，图表与 SVG 覆盖层共用） */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, size };
}

function useEchart(option: unknown, deps: unknown[]) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      try {
        const echarts = await import('echarts');
        if (disposed || !containerRef.current) return;
        const chart = echarts.init(containerRef.current);
        chartRef.current = chart;
        chart.setOption(option as never);
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => chart.resize());
          ro.observe(containerRef.current);
        }
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : '图表加载失败');
      }
    })();
    return () => {
      disposed = true;
      ro?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    if (chartRef.current) chartRef.current.setOption(option as never, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option]);
  return { containerRef, error };
}

/** 六维雷达图（ECharts 按需加载） */
export function RadarChart({
  indicators,
  values,
  name = '候选名',
  height = 280,
}: {
  indicators: Array<{ name: string; max: number }>;
  values: number[];
  name?: string;
  height?: number;
}) {
  const option = {
    animation: false,
    tooltip: { trigger: 'item' },
    radar: {
      indicator: indicators,
      radius: '52%',
      center: ['50%', '52%'],
      splitNumber: 5,
      axisName: { color: '#6b5b4b', fontSize: 11, margin: 10, overflow: 'break', width: 78 },
      splitLine: { lineStyle: { color: 'rgba(120, 90, 60, 0.18)' } },
      splitArea: { areaStyle: { color: ['rgba(255,250,240,0.6)', 'rgba(250,240,225,0.35)'] } },
      axisLine: { lineStyle: { color: 'rgba(120, 90, 60, 0.25)' } },
    },
    series: [{
      type: 'radar',
      name,
      data: [{ value: values, name, areaStyle: { opacity: 0.28 }, lineStyle: { width: 2 }, itemStyle: { color: '#b45309' } }],
    }],
  };
  const { containerRef, error } = useEchart(option, [JSON.stringify(values), JSON.stringify(indicators)]);
  return (
    <div className="chart-box" style={{ height }}>
      {error ? <p className="hint">图表不可用：{error}</p> : <div ref={containerRef} className="chart-canvas" />}
    </div>
  );
}

/** 大运走势曲线（启发式参考，ECharts 按需加载） */
export function LuckCurveChart({
  labels,
  values,
  height = 240,
}: {
  labels: string[];
  values: number[];
  height?: number;
}) {
  const option = {
    animation: false,
    grid: { left: 40, right: 18, top: 30, bottom: 34 },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: { color: '#6b5b4b', fontSize: 11 },
      axisLine: { lineStyle: { color: 'rgba(120,90,60,0.3)' } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: 25,
      alignTicks: false,
      splitLine: { lineStyle: { color: 'rgba(120,90,60,0.12)' } },
      axisLabel: { color: '#6b5b4b', fontSize: 11 },
    },
    series: [{
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: values,
      lineStyle: { color: '#b45309', width: 2.5 },
      itemStyle: { color: '#b45309' },
      areaStyle: { color: 'rgba(180, 83, 9, 0.12)' },
      name: '启发式节奏指数',
    }],
  };
  const { containerRef, error } = useEchart(option, [JSON.stringify(values), JSON.stringify(labels)]);
  return (
    <div className="chart-box" style={{ height }}>
      {error ? <p className="hint">图表不可用：{error}</p> : <div ref={containerRef} className="chart-canvas" />}
    </div>
  );
}

/** 双人周期同步曲线（A/B 两条节奏指数，ECharts 按需加载） */
export function DualLineChart({
  labels, seriesA, seriesB, height = 260,
}: {
  labels: string[];
  seriesA: number[];
  seriesB: number[];
  height?: number;
}) {
  const option = {
    animation: false,
    grid: { left: 40, right: 18, top: 36, bottom: 40 },
    tooltip: { trigger: 'axis' },
    legend: { top: 4, textStyle: { color: '#6b5b4b', fontSize: 11 } },
    xAxis: {
      type: 'category', data: labels,
      axisLabel: { color: '#6b5b4b', fontSize: 10, interval: Math.max(0, Math.floor(labels.length / 10)) },
      axisLine: { lineStyle: { color: 'rgba(120,90,60,0.3)' } },
    },
    yAxis: {
      type: 'value', min: 0, max: 100, interval: 25, alignTicks: false,
      splitLine: { lineStyle: { color: 'rgba(120,90,60,0.12)' } },
      axisLabel: { color: '#6b5b4b', fontSize: 11 },
    },
    series: [
      { name: 'A 节奏指数', type: 'line', smooth: true, symbolSize: 4, data: seriesA, lineStyle: { color: '#b45309', width: 2 }, itemStyle: { color: '#b45309' } },
      { name: 'B 节奏指数', type: 'line', smooth: true, symbolSize: 4, data: seriesB, lineStyle: { color: '#3d74b4', width: 2 }, itemStyle: { color: '#3d74b4' } },
    ],
  };
  const { containerRef, error } = useEchart(option, [JSON.stringify(seriesA), JSON.stringify(seriesB), JSON.stringify(labels)]);
  return (
    <div className="chart-box" style={{ height }}>
      {error ? <p className="hint">图表不可用：{error}</p> : <div ref={containerRef} className="chart-canvas" />}
    </div>
  );
}
