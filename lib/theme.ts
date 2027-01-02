// 화면 모드. 이 기기에만 저장하고, 저장된 값이 없으면 시스템 설정을 따른다.
export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'theme';
const CHANGE_EVENT = 'themechange';

// <body> 맨 앞에서 실행해 첫 화면부터 맞는 색으로 그린다. 이후 시스템 설정이나 선택이 바뀌면 다시 적용한다.
export const THEME_SCRIPT = `(function(){var m=matchMedia('(prefers-color-scheme: dark)');function a(){var t=null;try{t=localStorage.getItem('${STORAGE_KEY}')}catch(e){}document.documentElement.classList.toggle('dark',t==='dark'||(t!=='light'&&m.matches))}a();m.addEventListener('change',a);addEventListener('${CHANGE_EVENT}',a)})()`;

export function loadTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function saveTheme(theme: Theme): void {
  try {
    if (theme === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 저장소가 막힌 브라우저에서는 시스템 설정을 계속 쓴다.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
