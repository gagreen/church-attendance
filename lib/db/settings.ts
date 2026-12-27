import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { assertAffected } from '@/lib/db/errors';
import type { AgeDisplay } from '@/lib/studentAge';

export type DepartmentSettings = {
  teachersCanViewAll: boolean;
  showLateButton: boolean;
  ageDisplay: AgeDisplay;
  reminderIncludeReview: boolean;
};

// 부서 설정은 그 부서 관리자만 바꿀 수 있다(departments_update). 읽기는 현재 사용자 정보(getAccess)가 함께 가져온다.
export async function updateDepartmentSettings(
  departmentId: string,
  patch: Partial<DepartmentSettings>,
  updatedBy: string
): Promise<void> {
  const supabase = await createClient();

  const update: TablesUpdate<'departments'> = { updated_by: updatedBy };
  if (patch.teachersCanViewAll !== undefined) update.teachers_can_view_all = patch.teachersCanViewAll;
  if (patch.showLateButton !== undefined) update.show_late_button = patch.showLateButton;
  if (patch.ageDisplay !== undefined) update.age_display = patch.ageDisplay;
  if (patch.reminderIncludeReview !== undefined) update.reminder_include_review = patch.reminderIncludeReview;

  const { data, error } = await supabase.from('departments').update(update).eq('id', departmentId).select('id');
  if (error) throw new Error(`departments 수정 실패: ${error.message}`);
  assertAffected(data, 'departments 수정');
}
