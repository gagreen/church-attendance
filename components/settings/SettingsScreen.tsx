'use client';

import { useState } from 'react';
import type { ChurchAdminData } from '@/app/actions/churchAdmin';
import type { MasterManagementData } from '@/app/actions/settings';
import { ClassesTab } from './ClassesTab';
import { DepartmentSettingsTab } from './DepartmentSettingsTab';
import { DepartmentsTab } from './DepartmentsTab';
import { StudentsTab } from './StudentsTab';
import { TeachersTab } from './TeachersTab';
import { TabBar } from '@/components/shared/TabBar';
import { useTerms } from '@/components/shared/terms';
import { DepartmentIdContext, useToast } from '@/components/shared/ui';

type TabKey = 'students' | 'teachers' | 'classes' | 'department' | 'church';

// 현재 부서의 학생·교사·반 명단과 부서 설정, 교회 관리. 데이터는 서버 페이지가 내려주고, 각 액션이 revalidatePath('/settings')로
// 저장 후 이 props를 새로 받아오게 한다(화면이 로컬 사본을 들고 있지 않는다).
// churchAdmin: 교회 관리자에게만 있는 교회 관리 탭 데이터. data가 null이면(활성 부서 없음) 교회 관리 탭만 보인다.
export function SettingsScreen({
  data,
  churchAdmin,
}: {
  data: MasterManagementData | null;
  churchAdmin: ChurchAdminData | null;
}) {
  const terms = useTerms();
  const dataTabs: { key: TabKey; label: string }[] = [
    { key: 'students', label: terms.student },
    { key: 'teachers', label: terms.teacher },
    { key: 'classes', label: terms.class },
    { key: 'department', label: '부서 설정' },
  ];
  const tabs = [...(data ? dataTabs : []), ...(churchAdmin ? [{ key: 'church' as const, label: '교회 관리' }] : [])];
  const [selectedTab, setTab] = useState<TabKey>(tabs[0]?.key ?? 'students');
  const tab = tabs.some((t) => t.key === selectedTab) ? selectedTab : (tabs[0]?.key ?? 'students');
  const toast = useToast();

  return (
    <DepartmentIdContext.Provider value={data?.departmentId ?? ''}>
      <div className="flex flex-1 flex-col">
        <div className="mx-auto w-full max-w-page px-3 pt-4 md:px-4 md:pt-7 pc:px-6">
          <h1 className="text-[28px] font-bold tracking-tight max-md:sr-only">관리</h1>
          <p className="mb-3 text-sm text-dim">
            {data ? `${data.departmentName} 관리` : '활성 부서가 없습니다. 부서를 추가하거나 다시 활성화해 주세요.'}
          </p>
          <TabBar label="관리" tabs={tabs} selected={tab} onSelect={setTab} />
        </div>

        <div
          role="tabpanel"
          id={`panel-${tab}`}
          aria-labelledby={`tab-${tab}`}
          className="mx-auto w-full max-w-page flex-1 px-3 py-4 md:px-4 pc:px-6"
        >
          {data && tab === 'students' && (
            <StudentsTab
              students={data.students}
              classes={data.classes}
              otherDepartmentClasses={data.otherDepartmentClasses}
              ageDisplay={data.settings.ageDisplay}
              showToast={toast.show}
            />
          )}
          {data && tab === 'teachers' && (
            <TeachersTab
              members={data.members}
              unassigned={data.unassigned}
              classes={data.classes}
              students={data.students}
              linkStudents={data.settings.termPreset === 'youth'}
              currentTeacherId={data.currentTeacherId}
              showToast={toast.show}
            />
          )}
          {data && tab === 'classes' && (
            <ClassesTab
              classes={data.classes}
              students={data.students}
              members={data.members}
              canReorganize={data.settings.termPreset === 'youth'}
              showToast={toast.show}
            />
          )}
          {data && tab === 'department' && <DepartmentSettingsTab settings={data.settings} showToast={toast.show} />}
          {churchAdmin && tab === 'church' && <DepartmentsTab data={churchAdmin} showToast={toast.show} />}
        </div>

        {toast.node}
      </div>
    </DepartmentIdContext.Provider>
  );
}
