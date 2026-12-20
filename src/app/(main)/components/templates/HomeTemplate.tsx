import { FilmNav } from '@/app/(main)/components/organisms/FilmNav';
import { FilmPlayer } from '@/app/(main)/components/organisms/FilmPlayer';
import { FilmScript } from '@/app/(main)/components/organisms/FilmScript';
import { FilmStage } from '@/app/(main)/components/organisms/FilmStage';
import '@/app/(main)/film.css';

/**
 * 홈은 "없으면 만든다"를 보여 주는 만화풍 3D 단편 영화다(three.js, 2분 7초).
 * 서버가 내보내는 것은 글 한 편(FilmScript)이고, 영화는 그 글을 자막으로 삼아 위에 얹힌다.
 * 그래서 JS가 없거나 WebGL이 안 떠도 내용은 같다.
 */
export const HomeTemplate = () => {
	return (
		<FilmStage>
			<FilmNav />
			<FilmPlayer />
			<FilmScript />
		</FilmStage>
	);
};
