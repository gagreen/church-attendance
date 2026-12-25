-- 학생 추가 개인정보(전부 선택 입력, null = 모름/미입력). 엑셀 일괄 등록과 설정 > 학생 탭에서 쓴다.
--
-- 조회·쓰기 범위는 students 행과 같다(기존 students_select·students_write 정책 그대로). 비상 연락에 써야 해서
-- 그 반을 볼 수 있는 교사·목사님도 조회한다.
alter table students
  add column school text,
  add column phone text,
  add column guardian_name text,
  add column guardian_relation text,
  add column guardian_phone text,
  add column infant_baptism boolean,
  add column catechumen boolean,
  add column baptism boolean;

-- insert는 이미 테이블 단위로 부여돼 있다. enrolled_date는 일괄 등록이 기존 학생의 등록일을 갱신할 때 쓴다.
grant update (
  enrolled_date, school, phone, guardian_name, guardian_relation, guardian_phone, infant_baptism, catechumen, baptism
) on students to authenticated;
