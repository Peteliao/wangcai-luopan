import { UtcInstant } from './types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** 将 UTC 时间戳转为儒略日 JD（Meeus Ch. 7） */
export function julianDayFromUtcMs(utcMs: number): number {
  return utcMs / 86_400_000 + 2440587.5;
}

/**
 * 均时差 Equation of Time（分钟，TST - LMST）
 * 算法：Jean Meeus《Astronomical Algorithms》Ch. 25 低精度太阳轨道 + Eq. 28.3
 * 精度：在 1900–2100 区间误差约 ±30 秒以内。
 *
 * 自检基准（2024 12:00 UTC）：
 *   2024-02-11 → -14.23 min (-14m 14s)
 *   2024-05-14 → +3.64 min  (+3m 38s)
 *   2024-07-26 → -6.56 min  (-6m 33s)
 *   2024-11-03 → +16.49 min (+16m 29s)
 */
export function getEquationOfTimeMinutes(utcInstant: UtcInstant): number {
  const jd = julianDayFromUtcMs(utcInstant);
  const T = (jd - 2451545.0) / 36525.0;

  // 太阳平黄经 L0（度，归一化到 [0, 360)）
  const L0 = (((280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360) + 360) % 360;
  // 太阳平近点角 M（度）
  const M = (((357.52911 + T * (35999.05029 - 0.0001537 * T)) % 360) + 360) % 360;
  const MRad = M * DEG2RAD;
  const L0Rad = L0 * DEG2RAD;

  // 地球轨道偏心率 e
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

  // 平黄赤交角 eps0 与章动简化修正（Meeus Eq. 22.2 & Ch. 25）
  const eps0 = 23.439291111 - T * (46.8150 / 3600 + T * (0.00059 / 3600 - T * 0.001813 / 3600));
  const omega = (125.04 - 1934.136 * T) * DEG2RAD;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * DEG2RAD;

  // Meeus Eq. 28.3（弧度）
  const y = Math.tan(eps / 2) ** 2;
  const eRad =
    y * Math.sin(2 * L0Rad) -
    2 * e * Math.sin(MRad) +
    4 * e * y * Math.sin(MRad) * Math.cos(2 * L0Rad) -
    0.5 * y * y * Math.sin(4 * L0Rad) -
    1.25 * e * e * Math.sin(2 * MRad);

  return eRad * RAD2DEG * 4;
}
