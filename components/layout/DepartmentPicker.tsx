'use client';

import { useState } from 'react';
import { selectDepartment } from '@/app/actions/department';

// 헤더 부서 선택. 바꾸면 화면 상태(선택한 반·날짜 등)가 이전 부서 기준이라 페이지를 새로 불러온다.
export function DepartmentPicker({
  departments,
  currentId,
}: {
  departments: { id: string; name: string }[];
  currentId: string;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(departmentId: string) {
    setSaving(true);
    setError(null);
    try {
      const result = await selectDepartment({ departmentId });
      if (result.ok) {
        window.location.reload();
        return;
      }
      setError(result.error);
    } catch (e) {
      console.error('부서 전환 실패:', e);
      setError('부서를 바꾸지 못했습니다. 다시 시도해 주세요.');
    }
    setSaving(false);
  }

  return (
    <span className="flex min-w-0 flex-col">
      <select
        aria-label="현재 부서"
        value={currentId}
        disabled={saving}
        onChange={(e) => change(e.target.value)}
        className="min-h-11 min-w-0 max-w-full truncate rounded-[14px] bg-paper text-base font-semibold md:text-lg"
      >
        {departments.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
