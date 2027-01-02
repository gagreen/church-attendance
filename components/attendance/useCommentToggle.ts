'use client';

import { useState } from 'react';

// 코멘트 입력란을 펼친 행의 id.
export function useCommentToggle() {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return { isOpen: (id: string) => openIds.has(id), toggle };
}
