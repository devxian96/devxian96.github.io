import Link from 'next/link';
import { NAV_ITEMS } from '@/constants/navigation';
import { PROFILE } from '@/constants/profile';

/**
 * 영화 내내 위에 떠 있는 사이트 링크. 영화를 끝까지 보지 않는 방문자도
 * 다른 페이지와 메일 주소를 여기서 찾는다. 결말 장면까지 기다리게 하지 않는다.
 */
export const FilmNav = () => {
	return (
		<nav className="film-nav" aria-label="사이트">
			<span className="film-mark">{PROFILE.handle}</span>
			{NAV_ITEMS.map((item) => (
				<Link key={item.href} href={item.href} prefetch={false} className="film-link">
					{item.label}
				</Link>
			))}
			<a href={`mailto:${PROFILE.email}`} className="film-link">
				메일
			</a>
		</nav>
	);
};
