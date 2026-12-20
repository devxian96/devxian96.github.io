'use client';

import { Pause, Play, RotateCcw } from 'lucide-react';
import { FILM } from '@/constants/film';
import { useFilm } from '@/hooks/useFilm';

const TOGGLE_LABEL = {
	loading: '영화 불러오는 중',
	playing: '일시정지',
	paused: '재생',
	unsupported: '재생',
} as const;

/**
 * 영화 무대(canvas)와 조작부. 재생·일시정지, 처음부터 보기, 탐색 바.
 * 움직이는 화면을 언제든 멈출 수 있어야 해서 재생 버튼은 영화 내내 화면에 있다.
 */
export const FilmPlayer = () => {
	const { canvasRef, status, onToggle, onReplay, onSeek } = useFilm();

	return (
		<>
			<canvas
				ref={canvasRef}
				className="film-canvas"
				role="img"
				aria-label="어두운 방에서 후드를 쓴 청년이 키보드를 칠 때마다 창밖에 건물이 솟는 만화풍 3D 애니메이션. 내용은 이 페이지의 글과 같다."
			/>
			<div className="film-bar" role="group" aria-label="영화 조작">
				<button
					type="button"
					className="film-toggle"
					onClick={onToggle}
					disabled={status === 'loading'}
					aria-label={TOGGLE_LABEL[status]}
				>
					{status === 'playing' ? <Pause aria-hidden size={18} /> : null}
					{status === 'playing' ? null : <Play aria-hidden size={18} />}
				</button>
				<button
					type="button"
					className="film-toggle"
					onClick={onReplay}
					disabled={status === 'loading'}
					aria-label="처음부터 다시 보기"
				>
					<RotateCcw aria-hidden size={18} />
				</button>
				<span className="film-time">0:00 / 2:07</span>
				<input
					type="range"
					className="film-range"
					min={0}
					max={FILM.duration}
					step={0.1}
					defaultValue={0}
					onInput={onSeek}
					aria-label="영화 위치"
				/>
			</div>
		</>
	);
};
