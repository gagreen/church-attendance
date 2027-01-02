# 화면 설계 — 학생 엑셀 일괄 등록

- as-is: 설정 > 학생 탭에서 학생을 한 명씩 등록한다.
- to-be: 관리자가 엑셀 양식([docs/templates/학생-일괄등록-양식.xlsx](../templates/학생-일괄등록-양식.xlsx))에 학생 명단을 채워 올리면, 미리보기로 행별 검증 결과를 확인한 뒤 한 번에 등록·갱신한다.
- 상태: **구현 완료** — 마이그레이션 `0016`(프로덕션 미적용)이 필요하다.
- 선행: 부서 확대 1단계([multi-department.md](multi-department.md), 마이그레이션 `0012`). 양식이 부서·생년월일·Grade Offset을 전제로 하므로, `students.birth_date`·`grade_offset`과 `classes.department_id`가 생긴 뒤에 구현한다. 이 문서는 부서 확대 이후 스키마를 기준으로 쓴다.

## 범위

- 대상 화면: 설정(`/settings`) > 학생 탭. 탭 상단에 `엑셀로 일괄 등록` 버튼과 `양식 내려받기` 링크를 둔다.
- 권한: 학생 탭과 같다 — 대상 부서의 관리자(부서 관리자·교회 관리자). 앱에서 확인하고, `students` 쓰기 RLS("대상 부서의 admin")가 DB에서 한 번 더 막는다.
- 하지 않는 것: 학생 삭제·비활성화(엑셀에 없는 학생을 지우지 않는다), 부서 생성, 교사 일괄 등록, 출석 기록 가져오기. 없는 반은 기본적으로 오류이고, `없는 반은 새로 만들기`를 켰을 때만 만든다([없는 반 만들기](#없는-반-만들기)).

## 흐름

```
[양식 내려받기] → 관리자가 작성
   → [파일 선택] · `없는 반은 새로 만들기` 선택(기본 꺼짐) → 서버가 읽고 검증 (DB 쓰기 없음)
   → 미리보기: 행별 결과(신규 / 갱신 / 오류 + 사유), 요약(신규 n · 갱신 n · 오류 n), 만들거나 다시 활성화할 반 목록
   → [등록] (오류 행 제외, 유효 행만. 반을 먼저 만들고 학생 저장) → 결과 요약 표시 → 학생 목록 새로고침
```

1. **업로드·검증** — Server Action `previewStudentImport(formData)`가 파일을 받아 `exceljs`로 읽고, 행마다 검증·정규화하고 기존 학생과 대조해 미리보기 결과를 돌려준다. 이 단계에서는 DB에 쓰지 않는다.
2. **확정** — Server Action `commitStudentImport({ rows, createClasses })`가 미리보기에서 받은 정규화 행을 **서버에서 다시 검증**한 뒤 저장한다(클라이언트가 돌려준 값은 신뢰하지 않음). 파일을 다시 올리지 않게 하려고 정규화 행을 넘기되, 검증은 1단계와 같은 함수를 쓴다.
3. 미리보기와 확정 사이에 다른 관리자가 학생을 바꿨을 수 있으므로, 신규/갱신 판단과 반을 새로 만들지·다시 활성화할지·이미 있는 반을 쓸지는 확정 시점에 다시 정한다.

## 양식

시트 `학생 명단`, 1행은 제목 행, 2~201행 입력(200명). 시트 `작성 안내`는 안내용이라 읽지 않는다. 열은 **제목 행 텍스트로 찾는다**(열 순서가 바뀌어도 동작, 필수 열 제목이 없으면 파일 전체 오류).

| 열 | 필수 | 저장 위치 | 검증·정규화 |
| --- | --- | --- | --- |
| 부서* | O | (반 찾기용) | 활성 부서 이름과 정확히 일치. 업로드한 관리자가 admin인 부서여야 함 |
| 반* | O | `students.class_id` | 그 부서의 활성 반 이름과 일치(앞뒤 공백 제거, 대소문자 무시 — 반 이름 unique 규칙 `lower(btrim(name))`과 같게). 없거나 비활성인 반은 토글이 꺼져 있으면 오류, 켜져 있으면 만들거나 다시 활성화 |
| 이름* | O | `students.name` | `normalizeName`(앞뒤 공백 제거, 1~50자) |
| 생년월일* | O | `students.birth_date` | 엑셀 날짜 셀 또는 `YYYY-MM-DD` 문자열. 유효한 날짜, 미래 금지 |
| 학년 조정(빠른/유급) | - | `students.grade_offset` | `기본(0)`/`한 학년 위(+1)`/`한 학년 아래(-1)` … `세 학년 위(+3)`/`세 학년 아래(-3)` → 숫자(범위는 DB check와 같음, 별도 제한 없음). 비면 신규 행은 0, 갱신 행은 기존 값 유지. 그 외 값은 오류 |
| 나이(자동)·학년(자동) | - | 저장 안 함 | 읽지 않는다. 미리보기에는 서버가 `lib/studentAge.ts`로 계산한 학년/나이를 보여 준다 |
| 등록일 | - | `students.enrolled_date` | 날짜. 비면 업로드한 날(KST `todayInKST`). 갱신 행에서는 비어 있으면 기존 값 유지 |
| 특이사항 | - | `student_notes` | 비어 있지 않으면 메모 1건 추가(아래 "갱신 규칙") |
| 학교 | - | `students.school` (신규) | 문자열. 비면 null |
| 학생 전화번호 · 보호자 전화번호 | - | `student_contacts.phone` · `guardian_phone` (신규) | 문자열. 비면 null. 양식 안내 형식은 `010-1234-5678` |
| 보호자 이름 · 보호자 관계 | - | `students.guardian_name` · `guardian_relation` (신규) | 문자열. 비면 null |
| 유아세례 · 학습 · 세례/입교 | - | `students.infant_baptism` · `catechumen` · `baptism` (신규, boolean) | `O`→true, `X`→false, 비면 null(모름). 그 외 값은 오류 |

- 완전히 빈 행은 건너뛴다(오류 아님). 예시 행(이름에 `(예시)`가 붙은 행)은 오류로 표시하지 않고 건너뛴다.
- 셀 값 읽기: 날짜 셀은 `exceljs`가 셀에 적힌 날짜를 UTC `Date`로 주므로 UTC 날짜 부분을 그대로 `YYYY-MM-DD`로 쓴다(KST로 변환하면 시각이 붙은 셀이 하루 밀린다). 문자·숫자 셀은 문자열로 바꿔 앞뒤 공백을 제거한다. 수식 셀은 결과값(`result`)을 쓴다.

## 신규·갱신 판단

- **같은 학생 = 업로드 대상 부서 안에서 `이름` + `생년월일`이 같은 학생**(활성·비활성 모두). 양식 안내문("같은 이름+생년월일이 이미 있으면 정보를 갱신")과 같다.
  - 일치 1명 → 갱신. 일치 0명 → 신규. 일치 2명 이상 → 오류("같은 이름·생년월일 학생이 여럿").
  - 생년월일이 아직 없는 기존 학생(부서 확대 이관 직후)은 이름만으로 맞추지 않는다 — 신규로 만들어지면 중복이 생기므로, 같은 부서에 **이름이 같고 생년월일이 없는** 학생이 있으면 그 행은 오류("기존 학생의 생년월일을 먼저 입력")로 막는다. 이름+생년월일이 정확히 일치하는 학생이 따로 있으면 신규가 아니므로 갱신한다.
- 파일 안에서 같은 이름+생년월일이 두 번 나오면 두 행 모두 오류.
- DB에 이름+생년월일 unique 제약은 두지 않는다 — 실제로 동명이인·같은 생일이 있을 수 있고, 판단은 앱에서 한다. 관리자 여럿이 동시에 같은 파일을 올리는 경합은 규모상 고려하지 않는다.

### 갱신 규칙

- 추가 개인정보 열: 값이 있을 때만 바꾼다(빈 칸은 기존 값 유지).
- 바꾸는 것: 반(`class_id` — 반 이동과 같음, 과거 `attendance.class_id`는 그대로), `grade_offset`·등록일(각각 값이 있을 때만. 학년 조정을 0으로 되돌리려면 `기본(0)`을 고른다).
- 비활성 학생과 일치하면 **다시 활성화**한다(재등록으로 보며, 과거 기록이 이어진다).
- 특이사항: 그 학생에게 **같은 내용의 메모가 이미 있으면 추가하지 않는다**(같은 파일을 두 번 올려도 메모가 중복되지 않게).
- 이름·생년월일은 판단 키라 갱신 대상이 아니다(고치려면 학생 탭에서 개별 수정).

## 저장

- 토글을 켰으면 필요한 반을 먼저 만들거나 다시 활성화한다(반마다 한 번).
- 신규 행은 `students` insert 한 번(여러 행을 한 문장으로), 갱신 행은 행마다 update, 이어서 `student_notes` insert 한 번, 마지막으로 `student_contacts` upsert(값이 있는 전화번호만, 컬럼별로 한 번). 전화번호 저장이 실패해도 특이사항은 남고, 특이사항 저장이 실패하면 전화번호도 저장되지 않는다. 어느 쪽이든 같은 파일을 다시 등록하면 채워진다.
- 오류 행은 저장하지 않고 유효 행만 저장한다. 등록 결과에는 제외된 오류 행의 행 번호·이름·사유를 보고한다. 저장 중 DB 오류가 나면 그때까지 성공한 건수(준비한 반 수 포함)와 실패한 단계를 그대로 보여 준다(조용히 무시하지 않음).
- `lib/db/students.ts`에 일괄 insert·이름+생년월일 조회 헬퍼를 추가하고, Server Action은 `app/actions/students.ts`에 둔다. 파싱·검증은 DB와 무관한 순수 함수로 `lib/studentImport.ts`에 두고 Vitest로 테스트한다.

## 데이터 계약

```ts
// app/actions/students.ts
type ImportRowResult = {
  rowNumber: number;            // 엑셀 행 번호(사용자가 파일에서 찾을 수 있게)
  name: string;
  departmentName: string;
  className: string;
  gradeLabel: string | null;    // 미리보기용 계산값
  action: 'create' | 'update' | 'error';
  changes: string[];            // 눈에 띄는 변경('반 생성'·'반 다시 활성화', 갱신이면 '반 이동'·'재활성화'도)
  errors: string[];             // action='error'일 때 사유(여러 개 가능)
};
type ImportRow = {              // 확정 단계로 넘기는 정규화 행
  rowNumber: number;
  name: string;
  classId: string | null;       // classId와 newClass 중 하나만 값이 있다
  newClass: { departmentId: string; name: string } | null; // 없거나 비활성인 반(토글을 켰을 때만)
  birthDate: string;            // YYYY-MM-DD
  gradeOffset: number | null;   // null = 빈 칸(신규는 0, 갱신은 기존 값 유지)
  enrolledDate: string | null;
  note: string | null;
  school: string | null;
  phone: string | null;
  guardianName: string | null;
  guardianRelation: string | null;
  guardianPhone: string | null;
  infantBaptism: boolean | null;
  catechumen: boolean | null;
  baptism: boolean | null;
};
type ImportNewClass = {         // 등록하면 만들거나 다시 활성화할 반
  departmentId: string;
  departmentName: string;
  name: string;
  inactiveClassId: string | null; // 있으면 다시 활성화, null이면 새로 만들기
  studentCount: number;         // 이 반으로 등록될 유효 행 수
};
type PreviewStudentImportResult =
  | { ok: true; rows: ImportRowResult[]; validRows: ImportRow[]; newClasses: ImportNewClass[] }
  | { ok: false; error: string };   // 파일 자체 오류(형식·시트·필수 열 없음·크기 초과)
type CommitStudentImportResult =
  | { ok: true; created: number; updated: number; skipped: ImportRowResult[] }
  | { ok: false; error: string };

previewStudentImport(formData: FormData): Promise<PreviewStudentImportResult>; // file, createClasses('true'/'false')
commitStudentImport(params: { rows: ImportRow[]; createClasses: boolean }): Promise<CommitStudentImportResult>;
```

## 파일 제한·보안

- `.xlsx`만 받는다(확장자 + `exceljs` 읽기 성공 여부). `.xls`·`.csv`는 "양식 파일에 작성해 주세요" 오류.
- 파일 크기 1MB 이하, 데이터 행 200행 이하. Server Action 본문 한도는 multipart 경계·헤더까지 포함해 재므로 기본값 1MB로는 1MB 파일이 거부된다 — `next.config.ts`에서 `serverActions.bodySizeLimit`을 `2mb`로 올렸다(모든 Server Action에 적용).
- 셀 값은 문자열로만 다루고 수식은 실행하지 않는다(`exceljs`는 수식을 계산하지 않고 저장된 결과값만 준다).
- 양식 내려받기는 Route Handler(`/settings/student-import-template`)가 `docs/templates/`의 파일을 읽어 준다. 배포 번들에 파일이 들어가도록 `next.config.ts`의 `outputFileTracingIncludes`에 등록했다.
- 업로드한 파일은 서버에 저장하지 않는다(메모리에서 읽고 버림).
- 생년월일은 개인정보다. 미리보기 응답에는 학년/나이 계산값만 내려주고 생년월일 원본은 정규화 행(`ImportRow`)에만 담는다.

## 추가 개인정보 저장

- 전화번호 2개는 `student_contacts` 테이블에, 나머지 6개는 `students`에 nullable 컬럼으로 추가한다(`0016_student_personal_info.sql`). 갱신에 쓰는 `enrolled_date`와 새 6개 컬럼의 update 권한도 함께 준다. `students` RLS 정책은 바꾸지 않는다.
- `students` 컬럼의 조회 권한은 학생 행과 같다(그 반을 볼 수 있는 교사·목사님 포함). 전화번호는 부서 설정에 따라 담당 반이 아닌 교사에게 막힐 수 있다 — [permissions.md](../permissions.md).
- 학생 상세 화면에서 보여 주고, 설정 > 학생 탭에서 수정한다(수정 권한은 기존대로 부서 관리자). 개별 등록·수정 Server Action과 학생 상세 조회도 함께 고친다.
- 양식 안내대로 만 14세 미만은 보호자 동의를 받은 뒤 작성한다.

## 화면

```
설정 > 학생                              [양식 내려받기] [엑셀로 일괄 등록]

── 일괄 등록 (Sheet / 모달) ───────────────────────────
[파일 선택] 학생명단.xlsx                     [검증하기]
없는 반은 새로 만들기                            ( ○)

신규 12 · 갱신 3 · 오류 2
행  이름    부서    반     학년  결과
 3  홍길동  초등부  사랑반  초4   신규
 7  김철수  초등부  믿음반  초6   갱신(반 이동)
 9  이영희  초등부  소망반   -    오류: 없는 반 "소망반"
                                    [취소] [유효한 15명 등록]
```

- 토글을 켜고 검증하면 요약 아래에 반 목록이 나온다. 예: `초등부 · 소망반 · 새로 만들기 · 1명`. 행 결과는 `신규(반 생성)`처럼 표시한다.
- 모바일 폭에서는 표 대신 행별 카드로 보여 준다(기존 학생 탭과 같은 반응형 방식).
- 오류 행이 있어도 등록 버튼은 누를 수 있고, 버튼 문구에 실제 등록될 인원을 적는다.
- 실패(파일 오류·서버 오류)는 화면에 메시지로 표시한다.

## 테스트

- `lib/studentImport.test.ts`: 제목 행으로 열 찾기, 필수 열 누락, 빈 행·예시 행 건너뛰기, 날짜 셀/문자열/잘못된 날짜/미래 날짜, 학년 조정 문자열 → 숫자와 잘못된 값, 이름 길이, 파일 안 중복.
- 신규/갱신 판단: 일치 0·1·2명, 비활성 학생 재활성화, 생년월일 없는 동명 학생 차단, 같은 메모 중복 방지.
- 없는 반 만들기: 토글 꺼짐이면 오류(확정 요청의 `newClass`도 거부), 대소문자만 다른 이름 묶기, 비활성 반 구분, 유효 행 없는 반 제외, 확정 전에 생긴 같은 이름의 반 사용, 조작된 `newClass` 거부.
- 로컬 Supabase: 부서 관리자가 다른 부서 행을 올리면 앱 검증에서 오류, 앱 검증을 우회해도 RLS로 거부. 교사·목사님 계정은 Server Action이 거부.
- 화면: 개발 서버에서 양식 파일로 업로드 → 미리보기 → 등록, 모바일 폭 확인.

## 없는 반 만들기

업로드 화면에 `없는 반은 새로 만들기` 토글을 둔다. 기본값은 꺼짐이며, 꺼져 있으면 없는 반은 오류다(비활성 반도 없는 반으로 본다).

### 동작

- 토글은 [검증하기] 전에 고른다. 미리보기가 나온 뒤에 바꾸면 미리보기를 지우고 바로 다시 검증한다.
- 켜면 그 부서에 없는 반이 적힌 행은 오류가 아니라 `반 생성`(비활성 반이면 `반 다시 활성화`)이 붙은 신규/갱신으로 보여 준다.
- 미리보기 행 목록 위에 만들거나 다시 활성화할 반 목록(부서 · 반 이름 · 구분 · 인원)을 보여 준다. 오타가 새 반이 되는 것을 [등록] 전에 확인하기 위해서다.
- 반 이름은 반 탭과 같은 규칙(앞뒤 공백 제거, 1~50자)이다. 대소문자만 다른 이름은 한 반으로 만들고, 처음 나온 표기를 쓴다.
- 유효한 행이 하나도 없는 반은 만들지 않는다.
- **비활성 반과 이름이 같으면 다시 활성화한다**(반 이름은 비활성 반까지 포함해 부서 안에서 unique라 새로 만들 수 없다). 만들 반 목록에 `다시 활성화`로 구분해 보여 준다. 기존 담당 교사 배정은 그대로 살아난다.
- 부서는 만들지 않는다. 새 반에는 담당 교사도 배정하지 않는다(부서의 전체보기 설정이 꺼져 있으면 반 탭에서 배정하기 전까지 교사에게 보이지 않는다).

### 저장·권한

- 확정 요청에도 토글 값을 함께 보낸다. 꺼져 있으면 `newClass`가 든 행은 오류로 제외하고 반을 만들거나 활성화하지 않는다.
- 확정 때 서버가 부서 관리자 여부와 반 이름을 다시 검증하고, 반을 먼저 만든 뒤 학생을 저장한다. 그사이 같은 이름의 반이 생겼으면 그 반을 쓴다. 서버가 반 목록을 읽은 직후 다른 관리자가 같은 이름을 만든 드문 경우에는 중복 오류를 보여 주고, 다시 등록하면 그 반을 쓴다.
- 학생 저장이 실패하면 만든 반은 남는다. 오류 메시지에 알리고, 다시 올리면 그 반을 쓴다.
- 권한은 학생 등록과 같다(대상 부서의 관리자, `classes_write` RLS). 마이그레이션은 필요 없다.
