import Link from 'next/link';
import type { Teacher } from '@/lib/auth';
import { visibleNavItems, type AppNavKey } from '@/lib/navigation';
import { TERMS } from '@/lib/terms';
import { AccountMenu } from '@/components/layout/AccountMenu';
import { DepartmentPicker } from '@/components/layout/DepartmentPicker';
import { ChurchLogo, NavIcon } from '@/components/layout/icons';

// 공용 헤더: 현재 부서 + 주요 메뉴(모바일은 화면 하단 고정, md 이상은 상단) + 계정 메뉴.
// current가 없으면(알림 설정 등 메뉴에 없는 화면) 어떤 메뉴도 현재 화면으로 표시하지 않는다.
// department가 없으면(활성 부서가 없는 교회 관리자) 부서에 딸린 화면 메뉴를 숨긴다.
type HeaderUser = Pick<Teacher, 'name' | 'role' | 'memberships'> & { department?: Teacher['department'] };

export function AppHeader({ teacher, current }: { teacher: HeaderUser; current?: AppNavKey }) {
  const { department, memberships } = teacher;
  const roleLabels = { admin: '관리자', teacher: TERMS[department?.termPreset ?? 'school'].teacher, pastor: '목사님' };

  return (
    <header className="border-b border-edge bg-paper">
      <div className="mx-auto flex h-[68px] w-full max-w-page items-center justify-between gap-2 px-3 md:h-[82px] md:px-4 pc:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <ChurchLogo className="h-auto w-9 shrink-0 md:w-14 pc:w-20" />
          {department && memberships.length > 1 ? (
            <DepartmentPicker departments={memberships.map((m) => m.department)} currentId={department.id} />
          ) : (
            <p className="truncate text-lg font-semibold">{department?.name ?? '교회 관리'}</p>
          )}
        </div>

        <nav
          aria-label="주요 메뉴"
          className="app-nav flex gap-0.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:h-[calc(var(--nav-height)+env(safe-area-inset-bottom))] max-md:border-t max-md:border-edge max-md:bg-paper max-md:px-1.5 max-md:pt-1.5 max-md:pb-[calc(6px+env(safe-area-inset-bottom))] md:gap-2"
        >
          {visibleNavItems(teacher.role, department !== undefined).map((item) => (
            <Link
              key={item.key}
              href={item.href}
              data-tour={`nav-${item.key}`}
              aria-current={item.key === current ? 'page' : undefined}
              className={`flex min-h-11 items-center justify-center rounded-[14px] font-semibold transition max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:text-xs md:gap-1.5 md:px-2.5 md:text-[15px] pc:px-3.5 ${
                item.key === current ? 'bg-mint text-accent' : 'text-dim hover:bg-mint'
              }`}
            >
              <NavIcon name={item.key} />
              {item.label}
            </Link>
          ))}
        </nav>

        <AccountMenu
          name={teacher.name}
          roleLabel={roleLabels[teacher.role]}
          canUseNotifications={department !== undefined}
          hasTutorial={teacher.role !== 'admin'}
        />
      </div>
    </header>
  );
}
