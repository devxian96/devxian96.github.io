'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

/**
 * 서버에서 그릴 때와 hydration 중에는 false, 그 뒤에는 true다.
 * 링크로 이동해 와서 브라우저가 처음부터 그리는 화면은 첫 렌더부터 true다.
 */
export const useHydrated = () =>
	useSyncExternalStore(
		subscribe,
		() => true,
		() => false,
	);
