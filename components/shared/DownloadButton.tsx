import { secondaryButtonClass } from './ui';

// 엑셀 다운로드 버튼. 파일에 담기는 월과 범위를 버튼 옆에 함께 보여준다.
export function DownloadButton({
  label,
  scope,
  exporting,
  disabled,
  onClick,
}: {
  label: string;
  scope: string; // 예: 2026년 9월 · 사랑반
  exporting: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
      <span className="text-sm text-dim">{scope}</span>
      <button type="button" onClick={onClick} disabled={exporting || disabled} className={secondaryButtonClass}>
        {exporting ? '만드는 중…' : label}
      </button>
    </div>
  );
}
