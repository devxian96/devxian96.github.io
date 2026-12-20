'use client';

import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { FILM } from '@/constants/film';
import { useFilm } from '@/hooks/useFilm';

const TOGGLE_LABEL = {
	loading: '영화 불러오는 중',
	playing: '일시정지',
	paused: '재생',
	unsupported: '재생',
} as const;

/**
 * 영화 무대(canvas)와 조작부. 재생·일시정지, 처음부터 보기, 탐색 바, 소리와 음량.
 * 소리는 꺼진 채로 시작한다. 브라우저가 누르기 전의 소리를 막고, 조용한 곳에서 여는 사람도 있다.
 * 음량 막대는 소리를 켠 동안만 보인다.
 * 움직이는 화면을 언제든 멈출 수 있어야 해서 재생 버튼은 영화 내내 화면에 있다.
 */
export const FilmPlayer = () => {
	const { canvasRef, status, isLoud, isFetching, volume, onToggle, onReplay, onSeek, onMute, onVolume } = useFilm();
	const isHeard = isLoud && volume > 0;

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
				<div className="film-audio">
					{isLoud ? (
						<input
							type="range"
							className="film-volume"
							min={0}
							max={1}
							step={0.05}
							defaultValue={volume}
							onInput={onVolume}
							aria-label="음량"
							aria-valuetext={`${Math.round(volume * 100)}%`}
						/>
					) : null}
					{/* 켜고 끌 때 글자 폭이 같아야 다시 누르는 자리에 음량 막대가 끼어들지 않는다. */}
					<button
						type="button"
						className="film-toggle film-sound"
						onClick={onMute}
						disabled={status === 'loading'}
						aria-busy={isFetching}
					>
						{isHeard ? <Volume2 aria-hidden size={18} /> : <VolumeX aria-hidden size={18} />}
						<span className="film-hint">{isHeard ? '소리 끄기' : '소리 켜기'}</span>
					</button>
				</div>
			</div>
		</>
	);
};
