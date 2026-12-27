import Link from 'next/link';
import type { Teacher } from '@/lib/auth';
import { TERMS } from '@/lib/terms';
import { DepartmentPicker } from '@/components/layout/DepartmentPicker';
import { SignOutButton } from '@/components/auth/SignOutButton';

const NAV_ITEMS = [
  { key: 'attendance', href: '/', label: '출석' },
  { key: 'statistics', href: '/statistics', label: '통계' },
  // 마스터 관리·부서 설정: 현재 부서 관리자에게만 보인다(화면·액션도 requireAdmin으로 별도 차단).
  { key: 'settings', href: '/settings', label: '설정', adminOnly: true },
] as const;

export type AppNavKey = (typeof NAV_ITEMS)[number]['key'];

// 상단 공용 헤더: 사용자 정보 + 화면 이동 + 로그아웃. 화면이 늘어나면 NAV_ITEMS에 항목을 추가한다.
// wide: 본문이 PC에서 넓어지는 화면(통계)에서 헤더 폭도 맞춘다.
// current가 없으면(알림 설정 등 메뉴에 없는 화면) 어떤 메뉴도 현재 화면으로 표시하지 않는다.
// department가 없으면(활성 부서가 없는 교회 관리자) 부서에 딸린 화면 메뉴를 숨긴다.
type HeaderUser = Pick<Teacher, 'name' | 'role' | 'memberships'> & { department?: Teacher['department'] };

export function AppHeader({ teacher, current, wide = false }: { teacher: HeaderUser; current?: AppNavKey; wide?: boolean }) {
  const terms = TERMS[teacher.department?.termPreset ?? 'school'];
  const roleLabels = { admin: '관리자', teacher: terms.teacher, pastor: '목사님' };

  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800">
      <div className={`mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3 ${wide ? 'lg:max-w-6xl' : ''}`}>
        <div>
          <p className="text-sm font-semibold">교회 출석 관리</p>
          <p className="text-xs text-zinc-500">
            {teacher.name} · {roleLabels[teacher.role]} ·{' '}
            <Link href="/account/password" className="whitespace-nowrap underline hover:text-zinc-700 dark:hover:text-zinc-300">
              비밀번호 변경
            </Link>{' '}
            ·{' '}
            <Link href="/account/notifications" className="whitespace-nowrap underline hover:text-zinc-700 dark:hover:text-zinc-300">
              알림
            </Link>
          </p>
          {/* 이용 가능한 부서가 둘 이상일 때만 부서 선택을 보여준다(부서가 하나면 지금 화면과 같게) */}
          {teacher.department && teacher.memberships.length > 1 && (
            <DepartmentPicker
              departments={teacher.memberships.map((m) => m.department)}
              currentId={teacher.department.id}
            />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <nav aria-label="주요 화면" className="flex items-center gap-1">
            {NAV_ITEMS.filter(
              (item) => (teacher.department || item.key === 'settings') && (!('adminOnly' in item) || teacher.role === 'admin')
            ).map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={item.key === current ? 'page' : undefined}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  item.key === current
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <SignOutButton className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800" />
        </div>
      </div>
    </header>
  );
}
