'use client';

import { useState } from 'react';
import type { StatusCounts } from '@/app/actions/statistics';
import { summarizeDashboard, type DashboardData, type TrendPoint } from '@/lib/statistics/dashboard';
import { useTerms } from '@/components/shared/terms';

// 통계 > 대시보드 탭(관리자 전용, docs/screens/admin-dashboard.md). PC(lg)의 그리드 배치가 기준이고,
// lg 미만에서는 같은 블록을 한 열로 쌓는다.

function monthDay(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}`;
}

function monthLabel(date: string): string {
  return `${Number(date.split('-')[1])}월`;
}

function formatRate(rate: number | null): string {
  return rate === null ? '기록 없음' : `${rate}%`;
}

function Delta({ value, unit, label }: { value: number | null; unit: string; label: string }) {
  if (value === null) return <p className="mt-1 text-xs text-zinc-400">{label} 대비 -</p>;
  const tone = value > 0 ? 'text-emerald-600 dark:text-emerald-400' : value < 0 ? 'text-red-600 dark:text-red-400' : 'text-zinc-500';
  return (
    <p className={`mt-1 text-xs tabular-nums ${tone}`}>
      {label} 대비 {value > 0 ? '+' : ''}
      {value}
      {unit}
    </p>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-200 p-3 lg:p-4 dark:border-zinc-800">
      <p className="text-xs font-medium text-zinc-500">{title}</p>
      {children}
    </div>
  );
}

const big = 'mt-1 text-2xl font-semibold tabular-nums lg:text-3xl';

function TrendChart({
  title,
  caption,
  points,
  ratio,
  barLabel,
  xLabel,
  detail,
}: {
  title: string;
  caption: string;
  points: TrendPoint[];
  ratio: (p: TrendPoint) => number | null; // 0~1, null이면 기록 없음
  barLabel: (p: TrendPoint) => string;
  xLabel: (p: TrendPoint) => string;
  detail: (p: TrendPoint) => string;
}) {
  // 모바일은 hover가 없으므로 막대를 탭해 고른 값을 차트 아래 한 줄로 보여준다. 기본은 마지막(최신) 점.
  const [selected, setSelected] = useState(points.length - 1);
  const current = points[selected];
  const lastIndex = points.length - 1;
  const midIndex = Math.floor(lastIndex / 2);

  return (
    <section className="rounded-xl border border-zinc-200 p-3 lg:p-4 dark:border-zinc-800" aria-label={title}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-zinc-500">{caption}</p>
      </div>

      <div className="mt-3 grid h-40 grid-cols-12 items-end gap-1 lg:h-48 lg:gap-2">
        {points.map((p, i) => {
          const r = ratio(p);
          return (
            <button
              key={p.bucket}
              type="button"
              onClick={() => setSelected(i)}
              title={detail(p)}
              aria-label={detail(p)}
              aria-pressed={i === selected}
              className="flex h-full flex-col items-center justify-end gap-1"
            >
              <span className="hidden text-[11px] tabular-nums text-zinc-500 lg:block">{barLabel(p)}</span>
              {r === null ? (
                <span className="h-1 w-full rounded-sm border border-dashed border-zinc-300 dark:border-zinc-700" />
              ) : (
                <span
                  className={`w-full rounded-t-sm transition ${
                    i === selected ? 'bg-blue-600 dark:bg-blue-400' : 'bg-blue-300 hover:bg-blue-400 dark:bg-blue-800 dark:hover:bg-blue-600'
                  }`}
                  style={{ height: `${Math.max(2, Math.round(r * 100))}%` }}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-1 grid grid-cols-12 gap-1 text-center text-[11px] tabular-nums text-zinc-500 lg:gap-2">
        {points.map((p, i) => (
          // 모바일은 처음·가운데·끝 라벨만(좁은 칸에 겹치지 않게), PC는 전부.
          <span key={p.bucket} className={i === 0 || i === midIndex || i === lastIndex ? '' : 'invisible lg:visible'}>
            {xLabel(p)}
          </span>
        ))}
      </div>

      {current && <p className="mt-2 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">{detail(current)}</p>}
    </section>
  );
}

function CountsLine({ counts }: { counts: StatusCounts }) {
  return (
    <span className="tabular-nums">
      출석 {counts.출석} · 지각 {counts.지각} · 결석 {counts.결석} · 공예배 {counts.공예배}
    </span>
  );
}

export function DashboardScreen({ data, onOpenMonthly }: { data: DashboardData; onOpenMonthly: () => void }) {
  const terms = useTerms();
  const s = summarizeDashboard(data);
  const weekRecorded = s.week && s.week.recordedCount > 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-4 py-3 lg:max-w-6xl lg:gap-4">
      <p className="text-right text-xs text-zinc-500">기준: {monthLabel(data.asOf)} {Number(data.asOf.split('-')[2])}일 주</p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Card title="이번 주 출석인원">
          <p className={big}>
            {weekRecorded ? s.week!.presentPeople : '-'}
            <span className="text-base font-normal text-zinc-500"> / {s.week?.activeStudents ?? 0}명</span>
          </p>
          <Delta value={s.peopleDelta} unit="명" label="지난주" />
        </Card>
        <Card title="이번 주 출석률">
          <p className={big}>{formatRate(s.week?.presentRate ?? null)}</p>
          <Delta value={s.weekRateDelta} unit="%p" label="지난주" />
        </Card>
        <Card title="이번 달 출석률">
          <p className={big}>{formatRate(s.month?.presentRate ?? null)}</p>
          <Delta value={s.monthRateDelta} unit="%p" label="지난달" />
        </Card>
        <Card title="이번 주 입력">
          <p className={big}>
            {s.classesRecorded}
            <span className="text-base font-normal text-zinc-500"> / {s.classesTotal}{terms.class}</span>
          </p>
          <p className="mt-1 truncate text-xs text-zinc-500">
            {s.missingClassNames.length === 0 ? `모든 ${terms.class} 입력 완료` : `미입력: ${s.missingClassNames.join(', ')}`}
          </p>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        <TrendChart
          title="주별 추세"
          caption="최근 12주 · 막대 = 출석인원"
          points={data.weekly}
          ratio={(p) => (p.recordedCount === 0 || p.activeStudents === 0 ? null : p.presentPeople / p.activeStudents)}
          barLabel={(p) => (p.presentRate === null ? '-' : `${p.presentRate}%`)}
          xLabel={(p) => monthDay(p.bucket)}
          detail={(p) =>
            p.recordedCount === 0
              ? `${monthDay(p.bucket)} · 기록 없음`
              : `${monthDay(p.bucket)} · 출석인원 ${p.presentPeople}/${p.activeStudents}명 · 출석률 ${p.presentRate}% · 기록 ${p.recordedCount}건`
          }
        />
        <TrendChart
          title="월별 추세"
          caption="최근 12개월 · 막대 = 출석률"
          points={data.monthly}
          ratio={(p) => (p.presentRate === null ? null : p.presentRate / 100)}
          barLabel={(p) => (p.presentRate === null ? '-' : `${p.presentRate}%`)}
          xLabel={(p) => monthLabel(p.bucket)}
          detail={(p) =>
            p.presentRate === null
              ? `${p.bucket.slice(0, 4)}년 ${monthLabel(p.bucket)} · 기록 없음`
              : `${p.bucket.slice(0, 4)}년 ${monthLabel(p.bucket)} · 출석률 ${p.presentRate}% · 기록 ${p.recordedCount}건`
          }
        />
      </div>

      <section className="rounded-xl border border-zinc-200 p-3 lg:p-4 dark:border-zinc-800" aria-labelledby="class-compare">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="class-compare" className="text-sm font-semibold">
            {terms.class}별 비교 — 이번 달
          </h2>
          <p className="text-xs text-zinc-500">{terms.class}을 누르면 월별 상세</p>
        </div>
        {data.classes.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-400">조회할 수 있는 {terms.class}이 없습니다.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {data.classes.map((c) => (
              <li key={c.classId}>
                <button
                  type="button"
                  onClick={onOpenMonthly}
                  className="grid w-full grid-cols-[4.5rem_1fr_4.5rem] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-left hover:bg-zinc-50 lg:grid-cols-[6rem_1fr_5rem_18rem] dark:hover:bg-zinc-900"
                >
                  <span className="truncate text-sm font-medium">{c.className}</span>
                  <span className="h-3 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    {c.presentRate !== null && (
                      <span className="block h-full rounded-full bg-blue-500 dark:bg-blue-400" style={{ width: `${c.presentRate}%` }} />
                    )}
                  </span>
                  <span className="text-right text-sm font-semibold tabular-nums">{formatRate(c.presentRate)}</span>
                  {/* 모바일은 상태별 건수를 막대 아래 줄로 내린다. */}
                  <span className="col-span-3 text-xs text-zinc-500 lg:col-span-1">
                    <CountsLine counts={c.counts} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
