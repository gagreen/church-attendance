import { createClient } from '@/lib/supabase/server';
import type { TablesUpdate } from '@/lib/database.types';
import { assertAffected } from '@/lib/db/errors';
import type { AgeDisplay } from '@/lib/studentAge';
import type { TermPreset } from '@/lib/terms';

export type DepartmentSettings = {
  teachersCanViewAll: boolean;
  teachersCanViewOtherPhones: boolean; // 담당 반이 아닌 학생의 전화번호. teachersCanViewAll이 켜져 있을 때만 적용된다
  showLateButton: boolean;
  showTeacherAttendance: boolean;
  ageDisplay: AgeDisplay;
  termPreset: TermPreset;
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
  if (patch.teachersCanViewOtherPhones !== undefined) {
    update.teachers_can_view_other_phones = patch.teachersCanViewOtherPhones;
  }
  if (patch.showLateButton !== undefined) update.show_late_button = patch.showLateButton;
  if (patch.showTeacherAttendance !== undefined) update.show_teacher_attendance = patch.showTeacherAttendance;
  if (patch.termPreset !== undefined) update.term_preset = patch.termPreset;
  if (patch.ageDisplay !== undefined) update.age_display = patch.ageDisplay;
  if (patch.reminderIncludeReview !== undefined) update.reminder_include_review = patch.reminderIncludeReview;

  const { data, error } = await supabase.from('departments').update(update).eq('id', departmentId).select('id');
  if (error) throw new Error(`departments 수정 실패: ${error.message}`);
  assertAffected(data, 'departments 수정');
}
