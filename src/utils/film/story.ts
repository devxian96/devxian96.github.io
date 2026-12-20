import { FILM } from '@/constants/film';
import { HOME_SCREENS, HOME_TIMINGS } from '@/constants/home';
import { WORKS } from '@/constants/works';
import { ramp, smooth, track } from '@/utils/film/math';

/**
 * 이야기의 박자. 빈 땅이 내려다보이는 방에서 후드를 쓴 청년이 키보드를 친다.
 * 엔터를 칠 때마다 창밖에 건물이 하나씩 솟고, 정전 한 번을 지나 도시가 불을 켠다.
 *
 * 방(room.ts), 도시(city.ts), 컷(shots.ts)이 전부 이 값을 읽는다. 모두 시각의 순수 함수다.
 */

export const toolAt = (index: number) => FILM.toolsAt + index * FILM.toolStep;
export const toolHit = (index: number) => toolAt(index) + FILM.toolLand;
export const screenAt = (index: number) => FILM.screensAt + index * FILM.screenStep;
export const screenHit = (index: number) => screenAt(index) + FILM.screenLand;
export const timingAt = (index: number) => FILM.timingsAt + index * FILM.timingStep;
/** 마지막 시간표. 손을 뗐는데 키보드가 혼자 친다. */
export const SELF_AT = timingAt(HOME_TIMINGS.length - 1);

/** 엔터를 내리치는 순간들. 번쩍임이 1초에 세 번을 넘지 않게 서로 1초 넘게 떨어뜨린다(WCAG 2.3.1). */
export const HITS = [
	FILM.makeAt,
	...WORKS.map((_, index) => toolHit(index)),
	FILM.restartAt,
	...HOME_SCREENS.map((_, index) => screenHit(index)),
];

const EXTRAS = 3;
const EXTRA_SPAN = FILM.duration - FILM.extraAt;

/** 덤 하나의 길이와, 차례가 시작되고 솟기까지의 틈(초). 그 틈에는 팻말만 서 있다. */
export const EXTRA_STEP = EXTRA_SPAN / EXTRAS;
export const EXTRA_POP = 1.1;

/** 끝난 뒤의 시각을 덤이 되풀이되는 구간 안으로 접는다. */
export const foldAt = (time: number) =>
	time < FILM.duration ? time : FILM.extraAt + ((time - FILM.extraAt) % EXTRA_SPAN);

/** 지금 나온 덤의 순번과, 그 차례가 시작되고 지난 시간. 본편 중에는 없다. */
export const extraAt = (time: number) => {
	const since = foldAt(time) - FILM.extraAt;

	return since < 0
		? undefined
		: { index: Math.min(Math.floor(since / EXTRA_STEP), EXTRAS - 1), phase: since % EXTRA_STEP };
};

const lastHit = (time: number) => HITS.findLast((hit) => time >= hit);

/** 마지막 타격의 여운. 치는 순간 1이고 빠르게 0으로 준다. 덤이 솟을 때는 절반만 흔든다. */
export const impactAt = (time: number) => {
	const extra = extraAt(time);

	if (extra) {
		return extra.phase < EXTRA_POP ? 0 : 0.5 * Math.exp((EXTRA_POP - extra.phase) * 4.5);
	}

	return Math.exp(((lastHit(time) ?? -Infinity) - time) * 4.5);
};

/** 화면이 하얗게 튀는 짧은 순간. */
export const flashAt = (time: number) => 0.6 * (1 - ramp(time, lastHit(time) ?? -1, 0.14));

/** 타자 속도. 0이면 손이 멎는다. */
export const furyAt = (time: number) =>
	track(
		[
			[FILM.voidAt, 1],
			[FILM.voidAt + 0.2, 0],
			[FILM.makeAt + 0.5, 0],
			[FILM.makeAt + 1, 1],
			[FILM.outAt, 1],
			[FILM.outAt + 0.15, 0],
			[FILM.restartAt + 0.4, 0],
			[FILM.restartAt + 0.8, 1.25],
			[SELF_AT - 0.1, 1],
			[SELF_AT + 0.2, 0],
			[FILM.extraAt, 0],
			[FILM.extraAt + 0.4, 1],
		],
		time,
	);

/** 치켜든 두 손(왼손, 오른손). 오른손은 엔터마다, 두 손은 키보드가 혼자 칠 때 든다. */
export const raiseAt = (time: number): readonly [number, number] => {
	// 다음 타격까지 남은 시간. 덤에서는 무언가 솟는 순간이 타격이다.
	const extra = extraAt(time);
	const left = extra ? EXTRA_POP - extra.phase : (HITS.find((hit) => time < hit) ?? Infinity) - time;
	const slam = left < 0 ? 0 : smooth(ramp(-left, -0.55, 0.35)) * (1 - ramp(-left, -0.05, 0.05));
	const off = track(
		[
			[SELF_AT - 0.1, 0],
			[SELF_AT + 0.35, 0.6],
			[FILM.closeAt, 0.6],
			[FILM.closeAt + 0.5, 0],
		],
		time,
	);

	return [off, Math.max(slam, off)];
};

/** 도시가 솟은 정도. 도구 하나가 한 구역을 밀어 올린다. */
export const growAt = (time: number) =>
	WORKS.reduce((sum, _, index) => sum + smooth(ramp(time, toolHit(index), 1.1)), 0) / WORKS.length;

/** 불이 켜진 창의 비율. 정전 직전에 한 번 깜박인다. */
export const windowsAt = (time: number) =>
	track(
		[
			[FILM.toolsAt, 0.3],
			[FILM.outAt - 0.6, 0.5],
			[FILM.outAt - 0.45, 0.06],
			[FILM.outAt - 0.2, 0.45],
			[FILM.outAt, 0],
			[screenHit(0), 0],
			[screenHit(0) + 1, 0.35],
			[screenHit(1), 0.35],
			[screenHit(1) + 1, 0.55],
			[screenHit(2), 0.55],
			[screenHit(2) + 1, 0.78],
			[FILM.askAt, 0.8],
		],
		time,
	);

export type Display = 'code' | 'void' | 'error' | 'off';

/** 모니터에 뜬 것. */
export const displayAt = (time: number): Display => {
	if (time >= FILM.voidAt && time < FILM.makeAt) {
		return 'void';
	}

	if (time >= FILM.outAt && time < FILM.restartAt + 0.3) {
		return time < FILM.outAt + 2.7 ? 'error' : 'off';
	}

	return 'code';
};

/** 모니터에서 깜박이는 커서. 초당 한 번이 넘지 않는다. */
export const blinkAt = (time: number) => time % 1.1 < 0.62;

/** 도구 여섯이 서는 자리. 큰길 양쪽에 번갈아 선다. */
export const TOWERS = [
	{ left: -14, depth: -34, tall: 26, wide: 9 },
	{ left: 15, depth: -48, tall: 33, wide: 10 },
	{ left: -16, depth: -64, tall: 30, wide: 12 },
	{ left: 16, depth: -80, tall: 41, wide: 10 },
	{ left: -17, depth: -97, tall: 37, wide: 12 },
	{ left: 17, depth: -114, tall: 50, wide: 12 },
] as const;

/** 방은 7층이다. 거리는 이만큼 아래에 있다. */
export const STREET = -24;
/** 큰길 끝의 빈 땅. 크레인과 팻말만 서 있다. */
export const LOT = -152;
