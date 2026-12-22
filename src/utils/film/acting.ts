import { FILM } from '@/constants/film';
import { mix, ramp, smooth } from '@/utils/film/math';
import {
	EXTRA_POP,
	EXTRA_STEP,
	foldAt,
	screenAt,
	screenHit,
	SELF_AT,
	timingAt,
	toolAt,
	toolHit,
} from '@/utils/film/story';

export type Mouth = 'rest' | 'flat' | 'smirk' | 'grin' | 'gasp' | 'grit';

/** 한 순간의 연기. 각도는 라디안이고 +는 뒤로 젖힘, 고개를 듦, 고양이 쪽(왼쪽)이다. */
export type Act = {
	lean: number;
	twist: number;
	nod: number;
	turn: number;
	tilt: number;
	/** 눈썹을 치켜든 정도와 찌푸린 정도(-1~1). */
	brow: number;
	knit: number;
	/** 왼손이 안경을 밀어 올린 정도와 턱을 괸 정도(0~1). */
	push: number;
	chin: number;
	mouth: Mouth;
};

const CALM: Act = {
	lean: 0.02,
	twist: 0,
	nod: 0,
	turn: 0,
	tilt: 0,
	brow: 0,
	knit: 0,
	push: 0,
	chin: 0,
	mouth: 'rest',
};

const FOCUS: Partial<Act> = { lean: -0.03, nod: -0.05, knit: 0.6, mouth: 'flat' };
const HUNT: Partial<Act> = { lean: -0.1, nod: 0.05, knit: 1, mouth: 'grit' };
const ASIDE: Partial<Act> = { lean: 0, turn: -0.3, twist: -0.06, nod: -0.02, knit: 0.3, mouth: 'flat' };
const STUNNED: Partial<Act> = { lean: 0.07, nod: 0.06, brow: 1, knit: -0.4, mouth: 'gasp' };
const DEADPAN: Partial<Act> = { lean: 0.05, nod: -0.06, turn: 0.32, twist: 0.05, tilt: 0.07, mouth: 'flat' }; // prettier-ignore
const SCHEME: Partial<Act> = { lean: -0.02, nod: -0.08, knit: 0.9, mouth: 'smirk', push: 1 };
const SLAM: Partial<Act> = { lean: -0.09, nod: -0.1, knit: 1, mouth: 'grin' };
const PROUD: Partial<Act> = { lean: 0.05, nod: 0.09, tilt: -0.06, brow: 0.6, mouth: 'grin' };
const PONDER: Partial<Act> = { lean: -0.04, tilt: 0.1, nod: -0.04, turn: 0.08, brow: 0.3, knit: 0.2, chin: 1, mouth: 'rest' }; // prettier-ignore
const WEARY: Partial<Act> = { lean: -0.06, nod: -0.15, brow: 0.3, knit: -0.6, mouth: 'flat' };
const GRITTY: Partial<Act> = { lean: -0.05, nod: -0.06, knit: 1, mouth: 'grit' };
const CONTENT: Partial<Act> = { lean: 0.07, nod: 0.08, turn: 0.18, brow: 0.5, mouth: 'smirk' }; // prettier-ignore

/** 연기 대본. [시작 시각, 감정, 바뀌는 데 걸리는 시간(기본 0.35초)]. 시각 순으로 적는다. */
const SCRIPT: readonly (readonly [number, Partial<Act>, number?])[] = [
	[0, FOCUS],
	[1.9, ASIDE],
	[3, FOCUS],
	[5.8, HUNT, 0.6],
	// "결과 없음". 얼어붙었다가 고양이와 눈이 마주친다.
	[FILM.voidAt, STUNNED, 0.15],
	[FILM.voidAt + 1.2, DEADPAN, 0.45],
	// 없으면 만들면 된다. 안경을 밀어 올리고 씩 웃는다.
	[FILM.makeAt - 1.8, { ...SCHEME, push: 0 }, 0.3],
	[FILM.makeAt - 1.25, SCHEME, 0.3],
	[FILM.makeAt - 0.5, { ...SCHEME, push: 0 }, 0.3],
	[FILM.makeAt - 0.1, SLAM, 0.12],
	[toolAt(0), { ...FOCUS, mouth: 'smirk' }],
	[toolHit(0), PROUD],
	[toolAt(1), HUNT],
	[toolHit(1), SLAM, 0.12],
	[toolAt(2), { ...FOCUS, mouth: 'smirk' }],
	[toolHit(2), PROUD, 0.25],
	[toolAt(3), PONDER],
	[toolHit(3), SLAM, 0.12],
	[toolAt(4), ASIDE],
	[toolHit(4), PROUD, 0.25],
	[toolAt(5), HUNT],
	[toolHit(5), PROUD, 0.25],
	// 정전. 입이 벌어지고, 고개를 떨궜다가, 이를 악문다.
	[FILM.outAt, STUNNED, 0.12],
	[FILM.outAt + 2.6, WEARY, 0.8],
	[FILM.restartAt - 1.4, GRITTY, 0.4],
	[FILM.restartAt, SLAM, 0.12],
	[screenAt(0), HUNT],
	[screenHit(0), PROUD, 0.25],
	[screenHit(0) + 3, { ...FOCUS, mouth: 'smirk' }],
	[screenAt(1), PONDER],
	[screenHit(1), SLAM, 0.12],
	[screenHit(1) + 3, ASIDE],
	[screenAt(2), HUNT],
	[screenHit(2), PROUD, 0.25],
	[screenHit(2) + 5.5, { ...FOCUS, mouth: 'smirk' }],
	[timingAt(0), HUNT],
	[timingAt(0) + 2.2, { ...FOCUS, mouth: 'grit' }],
	[timingAt(0) + 3.3, WEARY, 0.5],
	[timingAt(1), PONDER],
	[timingAt(1) + 2.3, { ...FOCUS, lean: -0.08 }],
	[timingAt(2), ASIDE],
	[timingAt(2) + 1.6, HUNT],
	// 키보드가 혼자 친다. 놀라서 몸을 젖혔다가 웃어 버린다.
	[SELF_AT, { ...STUNNED, lean: 0.1, nod: -0.08 }, 0.18],
	[SELF_AT + 1.9, { ...PROUD, nod: -0.05 }, 0.4],
	[FILM.closeAt, CONTENT, 0.9],
	...[0, 1, 2].flatMap((lap): (readonly [number, Partial<Act>, number?])[] => {
		const from = FILM.extraAt + lap * EXTRA_STEP;

		return [
			[from, { ...SCHEME, push: 0 }],
			[from + EXTRA_POP, PROUD, 0.2],
			[from + EXTRA_POP + 1.8, lap === 1 ? PONDER : CONTENT, 0.4],
		];
	}),
];

/** 이 시각의 연기. 앞 감정에서 새 감정으로 넘어간다. */
export const actAt = (raw: number): Act => {
	const time = foldAt(raw);
	const now = Math.max(SCRIPT.findLastIndex(([at]) => time >= at), 0); // prettier-ignore
	const [at = 0, mood = {}, span = 0.35] = SCRIPT[now] ?? [];
	const after = { ...CALM, ...mood };
	const before = { ...CALM, ...(SCRIPT[now - 1]?.[1] ?? mood) };
	const share = smooth(ramp(time, at, span));
	const blend = (key: 'lean' | 'twist' | 'nod' | 'turn' | 'tilt' | 'brow' | 'knit' | 'push' | 'chin') =>
		mix(before[key], after[key], share);

	return {
		lean: blend('lean'),
		twist: blend('twist'),
		nod: blend('nod'),
		turn: blend('turn'),
		tilt: blend('tilt'),
		brow: blend('brow'),
		knit: blend('knit'),
		push: blend('push'),
		chin: blend('chin'),
		mouth: share < 0.5 ? before.mouth : after.mouth,
	};
};
