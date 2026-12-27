'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { TERMS, type TermPreset, type Terms } from '@/lib/terms';

const TermsContext = createContext<Terms>(TERMS.school);

// 페이지가 화면의 부서 설정으로 감싼다. 감싸지 않은 화면(부서 소속이 없는 화면)은 학교형이다.
export function TermsProvider({ preset, children }: { preset: TermPreset; children: ReactNode }) {
  return <TermsContext.Provider value={TERMS[preset]}>{children}</TermsContext.Provider>;
}

export function useTerms(): Terms {
  return useContext(TermsContext);
}
