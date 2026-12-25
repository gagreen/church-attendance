'use client';

import { useState } from 'react';
import {
  commitStudentImport,
  previewStudentImport,
  type ImportRow,
  type ImportRowResult,
} from '@/app/actions/students';
import { Sheet } from '@/components/shared/Sheet';
import { inputClass, primaryButtonClass, secondaryButtonClass, useAction } from '@/components/shared/ui';
import { IMPORT_MAX_BYTES } from '@/lib/studentImport';

type Preview = { rows: ImportRowResult[]; validRows: ImportRow[] };
type Done = { created: number; updated: number; skipped: ImportRowResult[] };

function resultText(row: ImportRowResult): string {
  if (row.action === 'error') return `오류: ${row.errors.join(' / ')}`;
  if (row.action === 'create') return '신규';
  return row.changes.length > 0 ? `갱신(${row.changes.join(', ')})` : '갱신';
}

export function StudentImportSheet({ onClose }: { onClose: () => void }) {
  // 오류 내용을 읽고 파일을 고쳐야 하므로 사라지는 토스트 대신 시트 안에 남겨 둔다.
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction(setError);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  function selectFile(next: File | null) {
    setFile(next);
    setPreview(null);
    setError(next && next.size > IMPORT_MAX_BYTES ? '파일이 너무 큽니다. (1MB 이하)' : null);
  }

  function validate(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setPreview(null);
    const formData = new FormData();
    formData.set('file', file);
    run(async () => {
      const result = await previewStudentImport(formData);
      if (result.ok) setPreview(result);
      return result;
    });
  }

  function commit({ rows, validRows }: Preview) {
    setError(null);
    run(async () => {
      const result = await commitStudentImport({ rows: validRows });
      if (result.ok) {
        const skipped = [...rows.filter((r) => r.action === 'error'), ...result.skipped];
        setDone({ ...result, skipped: skipped.sort((a, b) => a.rowNumber - b.rowNumber) });
      }
      return result;
    });
  }

  const count = (action: ImportRowResult['action']) => preview?.rows.filter((r) => r.action === action).length ?? 0;

  return (
    // 저장 중에 닫으면 결과를 볼 수 없으므로 끝날 때까지 닫지 않는다.
    <Sheet open wide onClose={() => !pending && onClose()} title="학생 일괄 등록">
      {done ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm font-semibold">
            등록 완료 — 신규 {done.created}명 · 갱신 {done.updated}명 · 제외 {done.skipped.length}명
          </p>
          {done.skipped.length > 0 && <ResultRows rows={done.skipped} />}
          <button type="button" onClick={onClose} className={primaryButtonClass}>
            닫기
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <form onSubmit={validate} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="file"
              accept=".xlsx"
              aria-label="학생 명단 파일"
              disabled={pending}
              onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
              className={inputClass}
            />
            <button
              type="submit"
              disabled={!file || file.size > IMPORT_MAX_BYTES || pending}
              className={`${primaryButtonClass} shrink-0`}
            >
              {pending && !preview ? '검증 중…' : '검증하기'}
            </button>
          </form>
          <p className="text-xs text-zinc-500">
            양식 파일(.xlsx, 1MB·200명 이하)에 작성해 주세요. 이름과 생년월일이 같은 학생은 새로 만들지 않고 갱신합니다.
          </p>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-300"
            >
              {error}
            </p>
          )}

          {preview && (
            <>
              <p role="status" className="text-sm font-semibold">
                신규 {count('create')} · 갱신 {count('update')} · 오류 {count('error')}
              </p>
              <ResultRows rows={preview.rows} />
              <div className="flex justify-end gap-2">
                <button type="button" disabled={pending} onClick={onClose} className={secondaryButtonClass}>
                  취소
                </button>
                <button
                  type="button"
                  disabled={pending || preview.validRows.length === 0}
                  onClick={() => commit(preview)}
                  className={primaryButtonClass}
                >
                  {pending ? '처리 중…' : `유효한 ${preview.validRows.length}명 등록`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function ResultRows({ rows }: { rows: ImportRowResult[] }) {
  const errorClass = (row: ImportRowResult) => (row.action === 'error' ? 'text-red-600 dark:text-red-400' : '');

  return (
    <>
      <ul className="flex flex-col gap-2 sm:hidden">
        {rows.map((r) => (
          <li key={r.rowNumber} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
            <p className="text-sm font-semibold">
              {r.name || '(이름 없음)'} <span className="text-xs font-normal text-zinc-500">{r.rowNumber}행</span>
            </p>
            <p className="text-xs text-zinc-500">
              {r.departmentName || '-'} · {r.className || '-'} · {r.gradeLabel ?? '-'}
            </p>
            <p className={`text-xs ${errorClass(r)}`}>{resultText(r)}</p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left text-sm sm:table">
        <thead className="text-xs text-zinc-500">
          <tr>
            {['행', '이름', '부서', '반', '학년/나이', '결과'].map((h) => (
              <th key={h} scope="col" className="px-2 py-1 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.rowNumber} className="border-t border-zinc-200 align-top dark:border-zinc-800">
              <td className="px-2 py-1.5">{r.rowNumber}</td>
              <td className="px-2 py-1.5">{r.name || '-'}</td>
              <td className="px-2 py-1.5">{r.departmentName || '-'}</td>
              <td className="px-2 py-1.5">{r.className || '-'}</td>
              <td className="px-2 py-1.5">{r.gradeLabel ?? '-'}</td>
              <td className={`px-2 py-1.5 ${errorClass(r)}`}>{resultText(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
