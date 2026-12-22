import { FILM } from '@/constants/film';
import { WORKS } from '@/constants/works';
import type { Frame, Palette } from '@/utils/film/ink';
import { ramp, smooth } from '@/utils/film/math';
import {
	EXTRA_STEP,
	foldAt,
	screenAt,
	screenHit,
	SELF_AT,
	STREET,
	timingAt,
	toolAt,
	toolHit,
	TOWERS,
} from '@/utils/film/story';

/**
 * 편집본. 한 쪽(page)에 칸(view)이 하나에서 셋까지 놓인다. 칸마다 카메라와 인쇄 색이 다르다.
 * 첫 칸이 자막 자리다. 가로 화면에서는 왼쪽, 세로 화면에서는 맨 아래에 놓인다. 얼굴은 뒤에 적는다.
 */

const MONITOR = { key: [0, 1.2, -0.82], range: 0.75 } as const;
const OPEN_AIR = { key: [90, 90, 60], range: 900 } as const;

const PALETTES = {
	/** 모니터 불빛만 있는 방. */
	room: {
		...MONITOR,
		shade: '#1a1145',
		lit: '#7df0ff',
		rim: '#ff2d78',
		skyTop: '#0a0822',
		skyLow: '#37186f',
		power: 2,
		fill: 0.14,
	},
	/** 손이 멎은 방. */
	hush: {
		...MONITOR,
		shade: '#0e1238',
		lit: '#c4e6ff',
		rim: '#3f7bff',
		skyTop: '#070a20',
		skyLow: '#16245c',
		power: 1.7,
		fill: 0.08,
	},
	alarm: {
		...MONITOR,
		shade: '#1c0416',
		lit: '#ff7a5a',
		rim: '#ff2440',
		skyTop: '#12030f',
		skyLow: '#4a0820',
		power: 2,
		fill: 0.06,
	},
	dark: {
		...MONITOR,
		shade: '#08070f',
		lit: '#1d2a55',
		rim: '#2c3d7c',
		skyTop: '#05040c',
		skyLow: '#0d0b20',
		power: 0.1,
		fill: 0,
	},
	dusk: {
		...MONITOR,
		shade: '#4a1566',
		lit: '#ffd27a',
		rim: '#ff5a3c',
		skyTop: '#8a2088',
		skyLow: '#ff7a3d',
		power: 2,
		fill: 0.26,
	},
	city: {
		...OPEN_AIR,
		shade: '#150a4e',
		lit: '#ffe45c',
		rim: '#ff2d8a',
		skyTop: '#120a52',
		skyLow: '#d42c98',
		power: 1,
		fill: 0.2,
	},
	sunset: {
		...OPEN_AIR,
		shade: '#4a1566',
		lit: '#ffd27a',
		rim: '#ff5a3c',
		skyTop: '#8a2088',
		skyLow: '#ff9a4d',
		power: 1.1,
		fill: 0.3,
	},
	blackout: {
		...OPEN_AIR,
		shade: '#0a0920',
		lit: '#2d3a78',
		rim: '#3a2a78',
		skyTop: '#06051a',
		skyLow: '#171040',
		power: 0.5,
		fill: 0.1,
	},
	dawn: {
		shade: '#3a2c94',
		lit: '#fff0b8',
		rim: '#ff7a4a',
		skyTop: '#3f86ea',
		skyLow: '#ffc488',
		key: [-90, 50, 40],
		range: 900,
		power: 1.1,
		fill: 0.32,
	},
} as const satisfies Record<string, Palette>;

type Look = keyof typeof PALETTES;
/** 카메라가 선 곳(x, y, z)과 보는 곳(x, y, z). */
type Camera = readonly [number, number, number, number, number, number];

interface View {
	look: Look;
	from: Camera;
	/** 쪽이 끝날 때의 카메라. 없으면 움직이지 않는다. */
	to?: Camera;
	/** 칸의 짧은 변을 기준으로 한 화각(도). */
	lens: number;
	/** 카메라를 옆으로 기울인 정도(라디안). */
	roll?: number;
	/** 나란한 칸 사이에서 차지하는 몫. */
	share?: number;
	/** 쪽이 열리고 이 칸이 나타나기까지(초). 없으면 열린 채로 시작한다. 쪽마다 하나는 비워 둬야 빈 종이가 번쩍이지 않는다. */
	wait?: number;
	/** 큰 그림 위에 얹는 작은 칸의 자리. */
	inset?: Frame;
	/** 작은 칸이 열리는 시각. 적으면 쪽이 바뀌어도 닫지 않고 그대로 이어 간다. */
	since?: number;
	/** 세로 화면에서 그림을 [왼쪽, 위]로 미는 몫. 작은 칸이 피사체를 가릴 때 고친다. */
	tall?: readonly [number, number];
	/** 가로 화면에만 놓는 작은 칸. 세로 화면에서는 자리가 없어 간판을 가린다. */
	wideOnly?: boolean;
}

interface Page {
	at: number;
	views: readonly View[];
	/** 칸 사이 선의 기울기. 칸이 둘 이상일 때만 쓴다. */
	skew?: number;
	/** 속도선. 타격의 여운에 더한다. */
	rush?: number;
}

const HANDS: Camera = [0.36, 0.9, -0.86, 0.02, 0.8, -0.46];
const ENTER: Camera = [0.4, 0.86, -0.7, 0.13, 0.8, -0.48];
const ABOVE: Camera = [0.02, 1.5, -0.3, 0.02, 0.76, -0.52];
const GLASSES: Camera = [0.1, 1.2, -0.62, 0.005, 1.235, -0.23];
const FACE: Camera = [0.16, 1.08, -0.86, 0, 1.2, -0.2];
const KITTY: Camera = [-0.36, 0.98, -0.22, -0.62, 0.95, -0.74];
const SKYLINE: Camera = [0, 12, -10, 0, -10, -90];
const CORNER: Frame = { left: 0.73, low: 0.56, right: 0.965, high: 0.94 };
/** 세로 화면의 작은 칸. 폭이 좁아 가로로 넓게 잡는다. */
const CORNER_TALL: Frame = { left: 0.54, low: 0.76, right: 0.95, high: 0.97 };

/**
 * 덤이 솟을 때 구석에 남는 작은 칸. 치는 손이 있어야 왜 솟는지 읽힌다.
 * 덤이 되풀이되는 내내 열려 있다. 쪽마다 여닫으면 사람이 사라졌다 나타나는 것처럼 보인다.
 */
const TYPING: View = {
	look: 'room',
	from: [0.46, 1.08, -0.86, -0.04, 1.05, -0.34],
	lens: 60,
	inset: CORNER,
	since: FILM.extraAt + 0.15,
};

/** 엔터를 치기 직전의 방. 도구마다 다른 칸으로 짧게 끊는다. */
const PRELUDES: readonly Omit<Page, 'at'>[] = [
	{
		skew: 0.1,
		views: [
			{ look: 'room', from: HANDS, lens: 34 },
			{ look: 'room', from: GLASSES, lens: 26, wait: 0.2, share: 0.7 },
		],
	},
	{
		views: [
			{ look: 'room', from: [0.5, 1.5, 0.5, -0.1, 1.15, -1], to: [0.42, 1.45, 0.3, -0.1, 1.15, -1], lens: 42 },
		],
	},
	{
		skew: -0.08,
		views: [
			{ look: 'room', from: ENTER, lens: 30 },
			{ look: 'room', from: FACE, lens: 30, wait: 0.15 },
			{ look: 'hush', from: KITTY, lens: 30, wait: 0.3 },
		],
	},
	{ rush: 0.25, views: [{ look: 'room', from: ABOVE, to: [0.02, 1.3, -0.34, 0.02, 0.76, -0.52], lens: 40 }] },
	{
		skew: 0.12,
		views: [
			{ look: 'room', from: ENTER, lens: 32, wait: 0.2 },
			{ look: 'room', from: GLASSES, lens: 24, share: 0.6 },
		],
	},
	{
		rush: 0.35,
		views: [
			{ look: 'room', from: [-0.55, 1, -0.8, 0, 1.02, -0.3], to: [-0.45, 1, -0.75, 0, 1.02, -0.3], lens: 44 },
		],
	},
];

/** 건물이 솟는 순간. 건물마다 다른 각도에서 잡는다. */
const HEROES: readonly Omit<Page, 'at'>[] = TOWERS.map(({ left, depth, tall }, index) => {
	const top = STREET + tall;
	const face = { look: 'room', from: FACE, lens: 28, inset: CORNER, wait: 0.5, wideOnly: true } as const;
	const angles: readonly Omit<View, 'look'>[] = [
		{
			from: [2, -22.4, depth + 25, left + 2, top - 13, depth],
			to: [1, -22, depth + 22, left + 2, top - 9, depth],
			lens: 62,
			roll: 0.1,
		},
		{
			from: [left - 9, top + 12, depth + 17, left, top - 14, depth],
			to: [left - 12, top + 17, depth + 21, left, top - 10, depth],
			lens: 56,
			roll: -0.16,
		},
		{
			from: [6, -14, depth + 34, left, top - 13, depth],
			to: [4, -12, depth + 27, left, top - 9, depth],
			lens: 52,
		},
		{
			// 고가 철로가 간판을 가리지 않게 철로보다 앞에 선다.
			from: [-6, -11, depth + 23, left, top - 11, depth],
			to: [-4, -4, depth + 22, left, top - 8, depth],
			lens: 64,
			roll: -0.12,
		},
		{
			from: [left + 17, -22.4, depth + 23, left, top - 12, depth],
			to: [left + 15, -22.4, depth + 21, left, top - 7, depth],
			lens: 72,
			roll: 0.18,
		},
		{ from: [0, 4, -20, 2, -8, -90], to: [0, 15, -26, 2, -8, -90], lens: 50 },
	];

	return { views: [{ look: 'city', ...(angles[index] ?? angles[0]) } as View, ...(index === 2 ? [face] : [])] };
});

const PAGES: readonly Page[] = [
	// 1. 빈 땅이 내려다보이는 방. 뒤에서 옆으로 돌아 들어가며 앉은 사람을 발끝까지 보여 준다.
	{
		at: 0,
		views: [
			{
				look: 'room',
				from: [-1.15, 1.5, 2.1, -0.1, 0.95, -0.7],
				to: [-1.65, 1.12, 1.05, -0.1, 0.8, -0.42],
				lens: 46,
			},
		],
	},
	{ at: 3.4, rush: 0.2, views: [{ look: 'room', from: HANDS, to: [0.26, 0.88, -0.82, 0.02, 0.8, -0.46], lens: 36 }] },
	{
		at: 6,
		skew: 0.09,
		views: [
			{ look: 'room', from: ABOVE, lens: 34, wait: 0.3 },
			{ look: 'hush', from: KITTY, lens: 28, wait: 0.6 },
			{ look: 'room', from: GLASSES, lens: 24 },
		],
	},
	{
		at: FILM.voidAt,
		views: [
			{
				look: 'hush',
				// 고양이 얼굴이 이름 줄 위로 올라오게 아래를 본다.
				from: [0.62, 1.4, 0.1, -0.14, 0.84, -0.94],
				to: [0.5, 1.34, -0.04, -0.14, 0.84, -0.94],
				lens: 40,
			},
		],
	},
	{
		// 고양이가 본 얼굴. 놀란 입이 다물리고 눈이 가늘어진다.
		at: FILM.voidAt + 1,
		views: [
			{
				look: 'hush',
				from: [-0.62, 1.12, -0.86, 0.02, 1.17, -0.16],
				to: [-0.56, 1.12, -0.8, 0.02, 1.18, -0.16],
				lens: 30,
			},
		],
	},
	{
		at: FILM.makeAt - 1.9,
		skew: -0.1,
		views: [
			{ look: 'room', from: ENTER, lens: 30, wait: 0.5, share: 0.7 },
			{ look: 'hush', from: FACE, to: [0.1, 1.12, -0.7, 0, 1.22, -0.2], lens: 34 },
		],
	},
	// 2. 첫 엔터. 카메라가 창밖으로 빠져나간다.
	{
		at: FILM.makeAt,
		rush: 0.3,
		views: [{ look: 'room', from: ENTER, to: [0.36, 0.87, -0.68, 0.13, 0.82, -0.48], lens: 46, roll: 0.12 }],
	},
	{
		at: FILM.makeAt + 1.5,
		views: [{ look: 'city', from: [0.1, 1.9, 0.9, 0, 0.6, -12], to: [0, 2.4, -6, 0, -12, -70], lens: 58 }],
	},
	// 3. 도구 여섯.
	...WORKS.flatMap((_, index) => [
		{ at: toolAt(index), ...(PRELUDES[index] ?? { views: [] }) },
		{ at: toolHit(index), ...(HEROES[index] ?? { views: [] }) },
	]),
	// 4. 정전. 어둠 속에 남는 것은 고양이 눈과 커서뿐이다.
	{ at: FILM.outAt - 1, views: [{ look: 'city', from: SKYLINE, lens: 52 }] },
	{ at: FILM.outAt, views: [{ look: 'blackout', from: SKYLINE, lens: 52 }] },
	{
		at: FILM.outAt + 0.8,
		skew: 0.1,
		views: [
			{ look: 'alarm', from: FACE, to: [0.1, 1.1, -0.72, 0, 1.21, -0.2], lens: 36 },
			{ look: 'alarm', from: [0.5, 1.24, -0.22, 0.02, 1.12, -0.94], lens: 36, wait: 0.2, share: 0.8 },
		],
	},
	{
		at: FILM.outAt + 2.7,
		views: [
			{ look: 'dark', from: [-0.3, 1, -0.1, -0.62, 1, -0.74], to: [-0.34, 1, -0.2, -0.62, 1, -0.74], lens: 34 },
		],
	},
	{
		at: FILM.outAt + 4,
		views: [
			{
				look: 'dark',
				from: [-0.6, 1.3, -0.06, -0.3, 1.1, -0.94],
				to: [-0.52, 1.24, -0.26, -0.32, 1.1, -0.94],
				lens: 34,
			},
		],
	},
	{ at: FILM.restartAt - 0.55, views: [{ look: 'hush', from: [0.4, 0.88, -0.72, 0.2, 0.82, -0.46], lens: 36 }] },
	{
		at: FILM.restartAt + 0.6,
		rush: 0.45,
		views: [
			{
				look: 'room',
				from: [-0.3, 0.86, -0.88, 0, 0.95, -0.4],
				to: [-0.22, 0.84, -0.84, 0, 0.95, -0.4],
				lens: 50,
				roll: -0.1,
			},
		],
	},
	// 5. 서비스 셋이 켜진다. 조각이 맞춰지고, 날개가 돌고, 드론이 하늘에 그린다.
	{
		at: screenAt(0),
		views: [{ look: 'blackout', from: [-5, -21, -16, 0, -11, -44], to: [-4, -20, -20, 0, -10, -44], lens: 54 }],
	},
	{
		at: screenHit(0) - 0.2,
		views: [
			{ look: 'city', from: [-7, -19, -20, 0, -9, -44], to: [0, -9, -27, 0, -9.2, -44], lens: 46, roll: 0.06 },
		],
	},
	{
		at: screenHit(0) + 3.2,
		skew: 0.1,
		views: [
			{ look: 'city', from: [7, -5, -33, 2.5, -8, -44], to: [1, -7, -32, -2, -9, -44], lens: 40, share: 1.5 },
			{ look: 'room', from: GLASSES, lens: 28, wait: 0.25, share: 0.8 },
		],
	},
	{
		at: screenHit(0) + 6.4,
		views: [{ look: 'city', from: [10, 3, -18, 0, -9, -44], to: [5, 8, -14, 0, -10, -44], lens: 50, roll: -0.05 }],
	},
	{
		at: screenAt(1),
		skew: 0.1,
		views: [
			{ look: 'blackout', from: [2, -22, -62, -17, -2, -80], to: [1, -21, -64, -17, 0, -80], lens: 60 },
			{ look: 'room', from: HANDS, lens: 32, wait: 0.3, share: 0.6 },
		],
	},
	{
		at: screenHit(1),
		views: [
			{ look: 'city', from: [2, -7, -62, -15, 0.5, -79], to: [6, 4, -78, -15, 1, -79], lens: 50, roll: -0.07 },
		],
	},
	{
		at: screenHit(1) + 3.2,
		views: [{ look: 'city', from: [-3, 7, -66, -12, 2, -78], to: [0, -1, -71, -12, 1, -78], lens: 48 }],
	},
	{
		at: screenHit(1) + 6.4,
		views: [
			{ look: 'city', from: [16, 26, -46, -12, -2, -80], to: [9, 20, -50, -12, 0, -80], lens: 46, roll: 0.06 },
			TYPING,
		],
	},
	{
		at: screenAt(2),
		views: [
			{
				look: 'blackout',
				from: [-4, -21, -84, 0, -2, -138],
				to: [-3, -20, -88, 0, 9, -138],
				lens: 62,
				roll: 0.06,
			},
			{ look: 'hush', from: KITTY, lens: 26, inset: CORNER, wait: 0.4 },
		],
	},
	{
		at: screenHit(2),
		// 화면이 켜지는 순간이라 코앞에 간판이 걸리지 않게 큰길 가운데에 선다.
		views: [{ look: 'city', from: [-4, -8, -100, 0, 12, -138], to: [-3, 3, -108, 0, 12.6, -138], lens: 48 }],
	},
	{
		at: screenHit(2) + 3.2,
		views: [
			{ look: 'city', from: [5, -5, -116, 0, 11, -138], to: [4, 9, -112, 0, 12.5, -138], lens: 56, roll: -0.06 },
		],
	},
	{
		at: screenHit(2) + 6.4,
		views: [
			{ look: 'city', from: [0, 15, -40, 0, 6, -138], to: [0, 19, -24, 0, 5, -138], lens: 34 },
			{ look: 'room', from: ABOVE, lens: 40, inset: CORNER, wait: 0.3 },
		],
	},
	// 6. 걸린 시간만큼 쌓이는 머그잔. 마지막에는 키보드가 혼자 친다.
	{
		at: timingAt(0),
		views: [
			{
				look: 'room',
				from: [1.2, 1.02, -0.06, 0.4, 0.86, -0.55],
				to: [1.1, 1, -0.1, 0.4, 0.86, -0.55],
				lens: 36,
			},
		],
	},
	{
		at: timingAt(0) + 2.3,
		skew: 0.1,
		views: [
			{ look: 'room', from: ABOVE, lens: 40 },
			{ look: 'dusk', from: FACE, lens: 34, wait: 0.2, share: 0.8 },
		],
	},
	{
		at: timingAt(1),
		views: [
			{
				look: 'dusk',
				from: [0.85, 1.4, 0.05, 0.42, 0.82, -0.52],
				to: [0.8, 1.32, 0, 0.42, 0.82, -0.52],
				lens: 38,
				roll: 0.08,
			},
		],
	},
	{
		at: timingAt(1) + 2.3,
		views: [{ look: 'dusk', from: [-1.7, 1, 0.6, 0, 0.76, -0.38], to: [-1.5, 0.9, 0.5, 0, 0.76, -0.35], lens: 46 }],
	},
	{
		at: timingAt(2),
		views: [
			{
				look: 'room',
				from: [1.25, 0.84, 0.05, 0.36, 1.02, -0.55],
				to: [1.3, 0.84, 0.15, 0.36, 1.06, -0.55],
				lens: 44,
			},
		],
	},
	{
		at: timingAt(2) + 2.3,
		skew: 0.1,
		views: [
			{ look: 'room', from: HANDS, lens: 34, wait: 0.2 },
			{ look: 'dusk', from: KITTY, lens: 30 },
		],
	},
	{
		at: SELF_AT,
		rush: 0.15,
		views: [
			{
				look: 'dusk',
				from: [0.46, 1.08, -0.86, -0.06, 0.97, -0.34],
				to: [0.38, 1.05, -0.84, -0.06, 0.97, -0.34],
				lens: 62,
			},
			{ look: 'room', from: KITTY, lens: 26, inset: CORNER, wait: 0.7 },
		],
	},
	{
		at: SELF_AT + 2.5,
		rush: 0.1,
		views: [
			{
				look: 'room',
				from: [-0.34, 0.95, -0.82, 0.04, 0.79, -0.48],
				to: [-0.26, 0.93, -0.8, 0.04, 0.79, -0.48],
				lens: 44,
			},
		],
	},
	// 7. 날이 밝는다. 큰길 끝에 아직 빈 땅이 하나 있다.
	{
		at: FILM.closeAt,
		views: [
			{
				look: 'dawn',
				from: [-0.95, 1.42, -1.25, 0, 1.18, -0.2],
				to: [-5.6, 2.7, -8, -0.1, 1.2, -0.4],
				lens: 40,
			},
		],
	},
	{
		at: FILM.askAt - 0.6,
		views: [
			{
				look: 'dawn',
				// 제목 뒤로 광고판 글자가 지나가지 않게 마지막 광고판을 지나서 시작한다.
				from: [3, 4, -90, 0, -11, -136],
				to: [0, -12, -122, 0, -13, -152],
				lens: 48,
				tall: [0.14, 0.2],
			},
		],
	},
	// 8. 덤. 빈 땅에 하나씩 솟는다. 본편이 끝난 뒤에는 이 셋이 되풀이된다.
	{
		at: FILM.extraAt,
		views: [
			{
				look: 'dawn',
				from: [0, -12, -122, 0, -13, -152],
				to: [2, -20, -124, 0, -5, -152],
				lens: 50,
				tall: [0.14, 0.2],
			},
			TYPING,
		],
	},
	{
		at: FILM.extraAt + EXTRA_STEP,
		views: [
			{
				look: 'sunset',
				from: [-15, -19, -128, 0, -12, -152],
				to: [-9, -18, -124, 0, -12, -152],
				lens: 50,
				tall: [0, 0.15],
			},
			TYPING,
		],
	},
	{
		at: FILM.extraAt + EXTRA_STEP * 2,
		views: [
			{
				look: 'city',
				// 고양이 귀가 구석 칸에 가리지 않게 오른쪽을 본다.
				from: [3, -22, -124, 3.5, -13, -152],
				to: [1, -21, -127, 3.5, -13, -152],
				lens: 48,
				roll: 0.05,
				tall: [0, -0.12],
			},
			TYPING,
		],
	},
];

const GAP = 0.014;

interface Panel {
	palette: Palette;
	frame: Frame;
	camera: readonly number[];
	lens: number;
	roll: number;
	/** 쪽 전체를 혼자 쓰는 그림인지. 이때만 자막 자리를 비켜 그린다. */
	alone: boolean;
	tall: readonly [number, number];
}

interface Shot {
	panels: Panel[];
	skew: number;
	rush: number;
}

/** 나란한 칸의 자리. 가로 화면은 왼쪽부터, 세로 화면은 아래부터 늘어놓는다. */
const layOut = (rows: readonly View[], wide: boolean) => {
	const total = rows.reduce((sum, view) => sum + (view.share ?? 1), 0);
	const room = 1 - GAP * (rows.length + 1);
	let edge = GAP;

	return rows.map((view) => {
		const start = edge;
		const end = start + (room * (view.share ?? 1)) / total;

		edge = end + GAP;

		return wide
			? { left: start, low: GAP * 2, right: end, high: 1 - GAP * 2 }
			: { left: GAP * 2, low: start, right: 1 - GAP * 2, high: end };
	});
};

/** 그 시각의 쪽. */
export const shotAt = (clock: number, aspect: number): Shot => {
	const time = foldAt(clock);
	const index = Math.max(
		PAGES.findLastIndex((page) => time >= page.at),
		0,
	);
	const page = PAGES[index];

	if (!page) {
		return { panels: [], skew: 0, rush: 0 };
	}

	const wide = aspect >= 1;
	const end = PAGES[index + 1]?.at ?? FILM.duration;
	const through = ramp(time, page.at, Math.max(end - page.at, 0.01));
	// 빈 땅에 내려앉는 쪽만 천천히 멈춘다. 나머지는 움직이는 채로 끊는다.
	const gone = end === FILM.extraAt ? smooth(through) : through;
	const views = page.views.filter((view) => wide || !view.wideOnly);
	const rows = views.filter((view) => !view.inset);
	const places = layOut(rows, wide);
	const alone = rows.length === 1;

	const place = (view: View): Frame => {
		// 이어지는 칸은 접지 않은 시각으로 연다. 접은 시각이면 덤이 한 바퀴 돌 때마다 다시 열린다.
		const open =
			view.since === undefined
				? view.wait === undefined
					? 1
					: smooth(ramp(time, page.at + view.wait, 0.2))
				: smooth(ramp(clock, view.since, 0.2));

		if (view.inset) {
			const corner = wide ? view.inset : CORNER_TALL;

			return { ...corner, left: corner.right - (corner.right - corner.left) * open };
		}

		if (alone) {
			return { left: 0, low: 0, right: 1, high: 1 };
		}

		const full = places[rows.indexOf(view)] ?? { left: 0, low: 0, right: 1, high: 1 };

		return wide
			? { ...full, high: full.low + (full.high - full.low) * open }
			: { ...full, right: full.left + (full.right - full.left) * open };
	};

	return {
		panels: views.map((view) => ({
			palette: PALETTES[view.look],
			frame: place(view),
			camera: view.from.map((value, axis) => value + ((view.to?.[axis] ?? value) - value) * gone),
			lens: view.lens,
			roll: view.roll ?? 0,
			alone: alone && !view.inset,
			tall: view.tall ?? [0, 0.12],
		})),
		skew: !alone && wide ? (page.skew ?? 0) : 0,
		rush: page.rush ?? 0,
	};
};
