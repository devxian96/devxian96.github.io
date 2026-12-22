'use client';

import { useEffect, useRef, useState } from 'react';
import type { InputEvent } from 'react';
import { FILM, FILM_CHAPTERS } from '@/constants/film';
import type { Film } from '@/utils/film/createFilm';
import { createSound, VOLUME } from '@/utils/film/sound';
import type { Sound } from '@/utils/film/sound';

/** unsupported: WebGL이나 three.js를 못 올려서 영화 대신 글을 보여준다. */
export type FilmStatus = 'loading' | 'playing' | 'paused' | 'unsupported';

interface Engine {
	toggle: () => void;
	replay: () => void;
	seek: (time: number) => void;
	mute: () => void;
	volume: (level: number) => void;
}

const IDLE: Engine = {
	toggle: () => undefined,
	replay: () => undefined,
	seek: () => undefined,
	mute: () => undefined,
	volume: () => undefined,
};
/** 평균 프레임이 이보다 길면(초) 해상도를 낮춘다. 25fps. 화면이 원래 30fps인 기기는 느린 것으로 보지 않는다. */
const SLOW = 0.04;
/** 글꼴을 기다리는 한도(ms). 응답이 끝내 오지 않아도 영화는 시작한다. */
const FONT_WAIT = 3000;
/** 탐색 바에서 화살표 키 한 번에 움직이는 시간(초). */
const NUDGE = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 } as const;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const chapterAt = (time: number) => FILM_CHAPTERS.findLast((chapter) => time >= chapter.at) ?? FILM_CHAPTERS[0];

/**
 * 홈 영화의 시계. 시간을 흘리고 그 시각을 3D 장면, 자막, 탐색 바에 한꺼번에 쓴다.
 *
 * 자막은 서버가 그린 글 그대로다. 여기서는 `[data-from]`~`[data-to]` 구간에 드는 것에 `data-on`만 붙인다.
 * 프레임마다 React를 다시 그리지 않으려고 DOM에 직접 쓰고, 상태(`status`)가 바뀔 때만 React에 알린다.
 * 끝까지 가도 멈추지 않는다. 시계와 탐색 바는 끝에 머물고 장면은 덤(extras.ts)을 되풀이한다.
 * 주소에 `?t=23`을 붙이면 그 시각에 멈춘 채로 열린다. 장면을 점검할 때 쓴다.
 */
export const useFilm = () => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const engine = useRef<Engine>(IDLE);
	const [status, setStatus] = useState<FilmStatus>('loading');
	const [isLoud, setIsLoud] = useState(false);
	const [volume, setVolume] = useState(VOLUME);
	const [isFetching, setIsFetching] = useState(false);

	useEffect(() => {
		const canvas = canvasRef.current;
		const root = canvas?.closest<HTMLElement>('.film');

		if (!canvas || !root) {
			return undefined;
		}

		const cues = Array.from(root.querySelectorAll<HTMLElement>('[data-from]'), (node) => ({
			node,
			from: Number(node.dataset.from),
			to: Number(node.dataset.to ?? Infinity),
		}));
		const range = root.querySelector<HTMLInputElement>('.film-range');
		const readout = root.querySelector<HTMLElement>('.film-time');
		const asked = Number(new URLSearchParams(location.search).get('t'));
		const parked = Number.isFinite(asked) && asked > 0;
		let film: Film | undefined;
		let sound: Sound | undefined;
		let loud = false;
		let level = VOLUME;
		let time = parked ? Math.min(asked, FILM.duration) : 0;
		let current: FilmStatus = 'loading';
		let held = false;
		let gone = false;
		let frame = 0;
		let last = performance.now();
		let pace = 0.016;

		const isFilm = () => current !== 'unsupported';

		const set = (next: FilmStatus) => {
			current = next;
			root.dataset.mode = next;
			root.toggleAttribute('data-film', isFilm());
			setStatus(next);
		};

		const paint = () => {
			const shown = Math.min(time, FILM.duration);

			cues.forEach(({ node, from, to }) => node.toggleAttribute('data-on', time >= from && time < to));

			if (range) {
				range.value = String(shown);
				// 재생 중에 시각까지 넣으면 스크린리더가 매초 읽는다. 그때는 장면 이름만 알린다.
				range.setAttribute(
					'aria-valuetext',
					`${current === 'playing' ? '' : `${clock(shown)}, `}${chapterAt(time).label} 장면`,
				);
			}

			if (readout) {
				readout.textContent = `${clock(shown)} / ${clock(FILM.duration)}`;
			}

			film?.render(time);
		};

		const tick = (now: number) => {
			// 탭을 떠났다 돌아오면 지난 시간이 한꺼번에 들어온다. 건너뛰지 않고 이어서 보이게 자른다.
			const delta = Math.min((now - last) / 1000, 0.1);

			frame = requestAnimationFrame(tick);
			last = now;

			const running = current === 'playing' && !held;

			sound?.follow(time, running && loud);

			if (!running) {
				return;
			}

			time += delta;
			pace += (delta - pace) * 0.04;

			if (pace > SLOW) {
				pace = 0.016;
				film?.relax();
			}

			paint();
		};

		const load = () => {
			set('loading');
			paint();
			// 간판과 효과음을 글꼴이 온 뒤에 그려야 한다. 글꼴을 못 받아도 영화는 시작한다.
			Promise.all([
				import('@/utils/film/createFilm'),
				Promise.race([
					document.fonts.load('700 40px Cafe24Ssurround', '쾅').catch(() => undefined),
					new Promise((resolve) => {
						setTimeout(resolve, FONT_WAIT);
					}),
				]),
			])
				.then(async ([{ createFilm }]) => {
					if (gone) {
						return;
					}

					// 모형을 굽는 동안 화면이 멎는다. 안내를 먼저 그린 뒤에 시작한다. 뒤에 있는 탭은 그림을 기다리지 않는다.
					root.dataset.mode = 'building';
					await new Promise((resolve) => {
						requestAnimationFrame(() => setTimeout(resolve));
						setTimeout(resolve, 200);
					});

					if (gone) {
						return;
					}

					film = createFilm(canvas, paint);
					set(parked ? 'paused' : 'playing');
					paint();
				})
				.catch(() => {
					if (!gone) {
						set('unsupported');
					}
				});
		};

		engine.current = {
			toggle: () => {
				// 전화나 앱 전환으로 브라우저가 소리를 멈췄을 수 있다. 사용자가 누른 지금 되살린다.
				sound?.resume();

				if (current === 'playing') {
					set('paused');
				} else if (current === 'paused') {
					set('playing');
				}

				paint();
			},
			replay: () => {
				sound?.resume();

				if (film) {
					time = 0;
					set('playing');
					paint();
				}
			},
			seek: (next) => {
				time = Math.min(Math.max(next, 0), FILM.duration);

				paint();
			},
			volume: (next) => {
				level = next;
				setVolume(next);
				sound?.volume(next);
			},
			mute: () => {
				const hear = (next: boolean) => {
					loud = next;
					setIsLoud(next);
				};
				// 음량을 0까지 내린 뒤에 누르면 끄지 않고 처음 음량으로 되살린다.
				const silent = loud && level === 0;

				hear(!loud || silent);

				if (silent) {
					const dial = root.querySelector<HTMLInputElement>('.film-volume');

					// 막대는 React가 값을 쥐지 않는다(탐색 바와 같다). 되살린 값을 직접 쓴다.
					if (dial) {
						dial.value = String(VOLUME);
					}

					engine.current.volume(VOLUME);
				}

				if (!sound) {
					const fresh = createSound(level);

					sound = fresh;
					setIsFetching(true);
					// 못 받으면 버튼을 되돌린다. 다시 누르면 새로 받는다.
					fresh
						.load()
						.catch(() => {
							if (!gone) {
								fresh.dispose();
								sound = undefined;
								hear(false);
							}
						})
						.finally(() => {
							if (!gone) {
								setIsFetching(false);
							}
						});
				}

				sound.resume();
			},
		};

		const resize = () => {
			film?.resize();
			paint();
		};

		const press = (event: KeyboardEvent) => {
			if (event.code === 'Space' && event.target === document.body && isFilm()) {
				event.preventDefault();
				engine.current.toggle();
			} else if (event.target === range && event.key in NUDGE) {
				event.preventDefault();
				engine.current.seek(time + NUDGE[event.key as keyof typeof NUDGE]);
			}
		};

		/**
		 * 자막 속 링크에 포인터나 키보드 포커스가 닿은 동안은 시간을 붙잡는다. 누르려던 링크가 사라지면 안 된다.
		 * 꺼진 자막의 링크로 포커스가 가면 그 자막이 켜지는 시각으로 옮긴다.
		 * 눌러서 생긴 포커스는 세지 않는다. 손을 뗀 뒤에도 포커스가 남아 영화가 멈춘 채로 있게 된다.
		 */
		const hold = (event: Event) => {
			const link = event.target instanceof Element ? event.target.closest('.film-script a') : null;
			const focused = event.type === 'focusin' && link !== null && link.matches(':focus-visible');

			held = focused || (event.type === 'pointerover' && link !== null);

			if (focused && isFilm()) {
				const cue = link.closest<HTMLElement>('[data-from]');

				if (cue && !cue.hasAttribute('data-on')) {
					engine.current.seek(Number(cue.dataset.from));
				}
			}
		};

		const tap = () => engine.current.toggle();

		// 탭을 떠나면 프레임이 멎어 tick이 소리를 멈추지 못한다.
		const leave = () => sound?.follow(time, false);

		// 멈춰 있는 동안 GPU가 화면을 잃었다 돌아오면 다시 그릴 사람이 없다. three.js가 먼저 복구하도록 한 프레임 미룬다.
		const revive = () => requestAnimationFrame(paint);

		load();
		frame = requestAnimationFrame(tick);
		addEventListener('resize', resize);
		addEventListener('keydown', press);
		document.addEventListener('visibilitychange', leave);
		canvas.addEventListener('click', tap);
		canvas.addEventListener('webglcontextrestored', revive);
		['pointerover', 'pointerout', 'focusin', 'focusout'].forEach((type) => root.addEventListener(type, hold));

		return () => {
			gone = true;
			engine.current = IDLE;
			cancelAnimationFrame(frame);
			removeEventListener('resize', resize);
			removeEventListener('keydown', press);
			document.removeEventListener('visibilitychange', leave);
			canvas.removeEventListener('click', tap);
			canvas.removeEventListener('webglcontextrestored', revive);
			['pointerover', 'pointerout', 'focusin', 'focusout'].forEach((type) =>
				root.removeEventListener(type, hold),
			);
			film?.dispose();
			sound?.dispose();
			// 뒤늦게 도착한 그림이 paint를 불러도 치운 장면을 다시 그리지 않게 한다.
			film = undefined;
		};
	}, []);

	return {
		canvasRef,
		status,
		isLoud,
		isFetching,
		volume,
		onMute: () => engine.current.mute(),
		onVolume: (event: InputEvent<HTMLInputElement>) => engine.current.volume(Number(event.currentTarget.value)),
		onToggle: () => engine.current.toggle(),
		onReplay: () => engine.current.replay(),
		onSeek: (event: InputEvent<HTMLInputElement>) => engine.current.seek(Number(event.currentTarget.value)),
	};
};
