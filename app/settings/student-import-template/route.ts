import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getAccess } from '@/lib/auth';

const FILENAME = '학생-일괄등록-양식.xlsx';

// 학생 일괄 등록 양식 내려받기. 링크로 바로 여는 주소라 실패하면 브라우저에 메시지가 그대로 보인다.
export async function GET() {
  const access = await getAccess();
  if (access.status !== 'ok') return new Response('접근 권한이 없습니다.', { status: 403 });

  try {
    const body = await readFile(path.join(process.cwd(), 'docs/templates', FILENAME));
    return new Response(new Uint8Array(body), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(FILENAME)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    console.error('학생 등록 양식 읽기 실패:', e);
    return new Response('양식 파일을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', { status: 500 });
  }
}
