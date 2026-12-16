# 로컬 RLS 역할별 확인 방법

로컬 Supabase(`supabase start`, `supabase db reset`으로 시드 적용)에서만 실행한다. 프로덕션이나 `--linked` 대상에는 절대 실행하지 않는다.

## 접속

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
```

포트가 다르면 `supabase status`의 `DB URL`을 쓴다.

## 시드 계정 (`supabase/seed.sql`)

| 역할 | 이메일 | auth uid |
| --- | --- | --- |
| 관리자 | admin@example.com | 11111111-1111-1111-1111-111111111101 |
| 교사(1·2반) | teacher1@example.com | 11111111-1111-1111-1111-111111111102 |
| 교사(3·4반) | teacher2@example.com | 11111111-1111-1111-1111-111111111103 |
| 교사(5·6반) | teacher3@example.com | 11111111-1111-1111-1111-111111111104 |
| 목사님 | pastor@example.com | 11111111-1111-1111-1111-111111111105 |

## 특정 사용자로 쿼리 실행

트랜잭션 안에서 역할과 JWT 클레임을 바꾸고, 끝나면 `rollback`해 시드 데이터를 오염시키지 않는다.

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';
-- 조회: 보여야 할 행 수와 비교
select count(*) from students;
-- 쓰기: 성공/실패(RLS 위반 에러 또는 0 rows) 확인
insert into ... ;
rollback;
```

## 꼭 확인할 조합

- 관리자 · 교사 · 목사님 각각 조회 / 쓰기
- 반에 종속된 데이터라면 `teachers_can_view_all`을 끈 상태도 확인한다(관리자 세션 또는 `postgres` 역할로 `update app_settings set teachers_can_view_all = false;` 후 교사 계정으로 재확인 — 트랜잭션 안에서 하고 rollback).
- "아무것도 안 보이는" 결과는 정책 누락일 가능성이 높다. 0건이 기대값인지 반드시 대조한다.
