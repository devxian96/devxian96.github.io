'use client';

import type { PropsWithChildren } from 'react';
import { useHydrated } from '@/hooks/useHydrated';

/**
 * 첫 페인트 전에 영화 배치를 켠다. 이게 없으면 글 배치가 한 번 보였다가 영화로 바뀐다.
 * 나머지 JS를 끝내 못 받으면 자막이 투명한 채로 남으므로, 10초 안에 hydration되지 않으면 글로 되돌린다.
 * hydration이 끝났는지는 아래에서 이 스크립트의 type이 text/plain으로 바뀌는 것으로 안다.
 */
const FILM_BOOTSTRAP = `
(function () {
  var script = document.currentScript;
  var film = script.parentElement;
  film.setAttribute('data-film', '');
  film.setAttribute('data-mode', 'loading');
  setTimeout(function () {
    if (script.type !== 'text/plain') {
      film.removeAttribute('data-film');
      film.removeAttribute('data-mode');
    }
  }, 10000);
})();
`;

/**
 * 영화가 올라가는 바탕. 홈에 들어오는 길이 둘이라 배치를 켜는 법도 둘이다.
 *
 * - 주소로 바로 열 때: 서버 마크업은 글 배치로 나가고 스크립트가 첫 페인트 전에 바꾼다. JS가 없으면 글로 남는다.
 * - 다른 페이지에서 링크로 올 때: 브라우저는 React가 그린 스크립트를 실행하지 않는다. 그래서 속성을 처음부터 붙이고,
 *   스크립트는 실행되지 않는 종류(text/plain)로 그려 React의 경고를 피한다.
 *
 * 스크립트가 hydration 전에 속성을 붙이므로 suppressHydrationWarning이 필요하다.
 */
export const FilmStage = ({ children }: PropsWithChildren) => {
	const hydrated = useHydrated();

	return (
		<main
			className="film"
			data-film={hydrated ? '' : undefined}
			data-mode={hydrated ? 'loading' : undefined}
			suppressHydrationWarning
		>
			<script
				type={hydrated ? 'text/plain' : 'text/javascript'}
				dangerouslySetInnerHTML={{ __html: FILM_BOOTSTRAP }}
			/>
			{children}
		</main>
	);
};
