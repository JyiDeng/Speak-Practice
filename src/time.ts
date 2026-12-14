/**
 * 统一按东八区（Asia/Shanghai, UTC+8）计算日期与显示时间。
 *
 * 背景：机器系统时区可能是 PST（UTC-8），和东八区差 16 小时。
 * 如果直接用浏览器本地时区算「今天」，凌晨训练的记录会被算到前一天，
 * 进度和连续天数都会错。所有面向用户的日期都从这里走。
 */

const TZ = 'Asia/Shanghai';

/** 把时间戳转成东八区的日历日，格式 YYYY-MM-DD */
export function dayKey(input: string | Date = new Date()): string {
  return new Date(input).toLocaleDateString('sv-SE', { timeZone: TZ });
}

/** 东八区的「今天」 */
export function todayKey(): string {
  return dayKey(new Date());
}

/** 在东八区日历日上加减天数，返回 YYYY-MM-DD */
export function shiftDay(key: string, delta: number): string {
  const [year, month, day] = key.split('-').map(Number);
  // 把东八区的日历日当成 UTC 的同一天来推进，避免经过本地时区
  const shifted = new Date(Date.UTC(year, month - 1, day + delta));
  return shifted.toISOString().slice(0, 10);
}

/** 东八区的完整时间，如 2026-12-05 21:01 */
export function formatDateTime(input: string | Date): string {
  return new Date(input).toLocaleString('zh-CN', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 东八区的日期，如 2026-12-05 */
export function formatDate(input: string | Date): string {
  return new Date(input).toLocaleDateString('zh-CN', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}
