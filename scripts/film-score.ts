/**
 * 홈 영화의 소리를 만든다. 음악과 효과음을 한 파일(public/audio/film.mp3)로 굽는다.
 * 사용: bun run score (ffmpeg가 있어야 한다)
 * MP3로 굽는다. AAC는 풀지 못하는 브라우저(Chromium 공개판)가 있다.
 *
 * 재료는 scripts/film-audio에 있는 CC0 음원이다(출처는 그 폴더의 README.md).
 * 영화와 같은 시간표(film.ts, story.ts)를 읽으므로 컷 길이를 바꾸면 이것만 다시 돌리면 된다.
 * 덤이 되풀이되는 구간은 두 번 담는다. 재생할 때는 두 번째 것을 돌린다(sound.ts).
 * 그래야 앞바퀴의 여운까지 담겨 이음매가 들리지 않는다. 이 조건은 파일을 쓰기 전에 검사한다.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { FILM } from '@/constants/film';
import { clamp01, ramp, TAU, track } from '@/utils/film/math';
import { EXTRA_POP, EXTRA_STEP, furyAt, HITS, screenHit, SELF_AT, toolHit } from '@/utils/film/story';

/** 소리 크기. 듣고 조절할 때는 여기만 고친다. */
const LEVEL = { music: 0.62, squish: 0.3, debris: 0.12, thump: 0.4, typing: 0.16, heart: 0.28, riser: 0.13 };

const RATE = 44100;
const SPAN = FILM.duration - FILM.extraAt;
/** 이음매를 견주어 볼 여분(초). */
const SPARE = 1;
const LENGTH = Math.round((FILM.duration + SPAN + SPARE) * RATE);

type Pair = readonly [Float32Array, Float32Array];
/** 소리가 시작되고 지난 시간(초)을 받아 파형 값을 돌려준다. */
type Voice = (since: number) => number;
type Points = Parameters<typeof track>[0];

const pair = (): Pair => [new Float32Array(LENGTH), new Float32Array(LENGTH)];
const music = pair();
const effects = pair();
const wet = pair();

/* -------------------------------------------------------------------- 도구 -- */

const load = (name: string): Pair => {
	const raw = execFileSync(
		'ffmpeg',
		['-v', 'error', '-i', `scripts/film-audio/${name}`, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'],
		{ maxBuffer: 2 ** 28 },
	);
	const all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

	return [all.filter((_, index) => index % 2 === 0), all.filter((_, index) => index % 2 === 1)];
};

/** 표본 사이의 값을 3차 곡선으로 읽는다. 빠르기를 바꿔 읽어도 거칠어지지 않는다. */
const readAt = (side: Float32Array, spot: number) => {
	const base = Math.floor(spot);
	const part = spot - base;
	const [back, here, next, far] = [-1, 0, 1, 2].map((step) => side[base + step] ?? 0) as [
		number,
		number,
		number,
		number,
	];
	const bend = 2 * back - 5 * here + 4 * next - far + part * (3 * (here - next) + far - back);

	return here + 0.5 * part * (next - back + part * bend);
};

/** 씨앗이 같으면 늘 같은 잡음. 두 바퀴의 소리가 똑같아야 이음매가 없다. */
const noise = (seed: number) => {
	let state = (seed * 2654435761 + 1) | 0 || 1;

	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;

		return state / 2147483648;
	};
};

/** 상태 변수 필터. 낮은 소리, 가운데 소리, 높은 소리를 함께 돌려준다. */
const filter = () => {
	let one = 0;
	let two = 0;

	return (input: number, cutoff: number, sharp = 0.7) => {
		const turn = Math.tan((Math.PI * Math.min(cutoff, RATE * 0.45)) / RATE);
		const damp = 1 / sharp;
		const gain = 1 / (1 + turn * (turn + damp));
		const rest = input - two;
		const band = gain * one + turn * gain * rest;
		const low = two + turn * gain * one + turn * turn * gain * rest;

		one = 2 * band - one;
		two = 2 * low - two;

		return { low, band: band * damp, high: input - damp * band - low };
	};
};

const put = (at: number, length: number, voice: Voice, gain: number, pan = 0, echo = 0) => {
	// 시각이 표본 한가운데(.5)에 걸리면 바퀴마다 다르게 반올림된다. 한쪽으로 살짝 민다.
	const from = Math.round(at * RATE + 0.01);
	const count = Math.min(Math.round(length * RATE), LENGTH - from);
	const sides = [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)] as const;

	for (let i = 0; i < count; i += 1) {
		const value = voice(i / RATE) * gain;

		for (const side of [0, 1] as const) {
			const spot = from + i;

			effects[side][spot] = (effects[side][spot] ?? 0) + value * sides[side];
			wet[side][spot] = (wet[side][spot] ?? 0) + value * sides[side] * echo;
		}
	}
};

/* -------------------------------------------------------------------- 음악 -- */

interface Song {
	sound: Pair;
	/** 0번 마디의 첫 박이 놓인 시각과 한 마디의 길이(초). */
	first: number;
	bar: number;
}

/** 89BPM. 0~1번 마디는 저음이 없고 2번 마디에서 터진다. 22번부터는 끝맺음이다. */
const HIPHOP: Song = { sound: load('root-of-all-evil.ogg'), first: 0.16, bar: 240 / 89 };
/** 125BPM. 23번까지 쌓고, 31번에서 터지고, 71번에서 비우고, 83번부터 잦아든다. */
const ELECTRO: Song = { sound: load('fight-in-the-city.ogg'), first: 1.96, bar: 1.92 };

interface Clip {
	song: Song;
	/** 곡의 이 마디가 영화의 at(초)에 놓인다. */
	bar: number;
	at: number;
	/** 들리는 구간. since가 없으면 at부터다. */
	since?: number;
	until: number;
	/** 한 마디를 이 길이(초)로 읽는다. 짧을수록 빠르고 음도 높아진다. */
	length: number;
	loud: Points;
	/** 이보다 높은 소리를 막는다(Hz). 낮으면 벽 너머처럼 먹먹하다. */
	open: Points;
	/** 이보다 낮은 소리를 막는다(Hz). 올리면 바닥이 사라져 조마조마해진다. */
	floor?: Points;
	/** 끝에서 이 시간(초) 동안 테이프가 멈추듯 늘어진다. */
	brake?: number;
	echo?: number;
}

/** 크기를 귀가 듣는 대로(옥타브) 잇는다. */
const sweep = (points: Points, time: number) =>
	2 ** track(points.map(([at, value]) => [at, Math.log2(value)] as const) as unknown as Points, time);

const playClip = ({ song, bar, at, since = at, until, length, loud, open, floor, brake = 0, echo = 0.12 }: Clip) => {
	const speed = song.bar / length;
	const tools = [0, 1].map(() => ({ dull: filter(), soft: filter(), thin: filter() }));
	const stop = until - brake;
	const end = Math.min(Math.round(until * RATE), LENGTH);
	let cutoff = 0;
	let bottom = 0;
	let gain = 0;

	for (let i = Math.round(since * RATE + 0.01); i < end; i += 1) {
		const time = i / RATE;

		if (i % 64 === 0 || !cutoff) {
			cutoff = sweep(open, time);
			bottom = floor ? sweep(floor, time) : 0;
			gain = track(loud, time);
		}

		const late = Math.max(0, time - stop);
		const moved = Math.min(time, stop) - at + (brake ? late - (late * late) / (2 * brake) : 0);
		const spot = (song.first + bar * song.bar + moved * speed) * RATE;
		// 자른 자리에서 딱 소리가 나지 않게 앞뒤를 아주 짧게 눕힌다.
		const edge = clamp01((time - since) / 0.004) * clamp01((until - time) / 0.012);

		for (const side of [0, 1] as const) {
			const tool = tools[side];
			const raw = readAt(song.sound[side], spot);
			const muffled = tool ? tool.soft(tool.dull(raw, cutoff).low, cutoff).low : raw;
			const value = (bottom && tool ? tool.thin(muffled, bottom).high : muffled) * gain * edge;

			music[side][i] = (music[side][i] ?? 0) + value;
			wet[side][i] = (wet[side][i] ?? 0) + value * echo;
		}
	}
};

const drop = toolHit(0);
const [first, second, third] = [screenHit(0), screenHit(1), screenHit(2)];
const TOOL_BAR = FILM.toolStep / 1.5;
const FULL = 18000;

const CLIPS: readonly Clip[] = [
	// 어두운 방. 곡의 도입을 느리게 늘여 문 너머의 소리처럼 깐다. 답이 없을 때 뚝 끊긴다.
	{
		song: ELECTRO,
		bar: -1,
		at: 0,
		until: FILM.voidAt,
		length: FILM.voidAt / 4,
		loud: [
			[0, 0],
			[2.5, 1.1],
			[FILM.voidAt, 2],
		],
		open: [
			[0, 350],
			[5, 900],
			[FILM.voidAt, 5000],
		],
		echo: 0.5,
	},
	// 첫 엔터 뒤에 먹먹하게 시작해, 첫 건물이 솟는 순간 터진다. 건물마다 한 겹씩 열린다.
	{
		song: HIPHOP,
		bar: 2,
		at: drop,
		since: drop - TOOL_BAR * 2,
		until: FILM.outAt + 1.1,
		length: TOOL_BAR,
		loud: [
			[drop - TOOL_BAR * 2, 0.5],
			[drop - 0.02, 0.95],
			[drop, 0.66],
			[toolHit(2), 0.72],
			[toolHit(4), 0.82],
			[toolHit(5), 0.92],
			[FILM.outAt, 1],
		],
		open: [
			[drop - TOOL_BAR * 2, 300],
			[drop - 1.2, 1200],
			[drop - 0.02, 9000],
			[drop, 2600],
			[toolHit(1) - 0.02, 2600],
			[toolHit(1), 3800],
			[toolHit(2) - 0.02, 3800],
			[toolHit(2), 6000],
			[toolHit(3) - 0.02, 6000],
			[toolHit(3), 9000],
			[toolHit(4) - 0.02, 9000],
			[toolHit(4), FULL],
			[FILM.outAt, FULL],
		],
		// 마지막 건물 뒤로 바닥을 걷어 내 다음 드롭을 기대하게 한다. 그 자리에 정전이 온다.
		floor: [
			[toolHit(5), 20],
			[toolHit(5) + 1, 30],
			[FILM.outAt - 0.1, 420],
			[FILM.outAt, 20],
		],
		brake: 1.1,
	},
	// 두 번째 엔터. 다른 곡, 더 빠른 박자로 돌아온다.
	{
		song: ELECTRO,
		bar: 31,
		at: first,
		since: FILM.restartAt,
		until: second,
		length: FILM.screenStep / 5.5,
		loud: [
			[FILM.restartAt, 0.5],
			[first - 0.24, 1.2],
			[first - 0.2, 0.06],
			[first - 0.01, 0.06],
			[first, 1.45],
			[second - 0.24, 1.45],
			[second - 0.2, 0.06],
			[second, 0.06],
		],
		open: [
			[FILM.restartAt, 260],
			[first - 0.2, 4200],
			[first, 7000],
			[second, 7000],
		],
		floor: [
			[FILM.restartAt, 20],
			[first - 1.6, 30],
			[first - 0.1, 300],
			[first, 20],
		],
	},
	// 화면이 하나 설 때마다 박자와 음이 한 칸씩 올라간다. 타격은 늘 박자 위에 떨어진다.
	{
		song: ELECTRO,
		bar: 37,
		at: second,
		until: third,
		length: FILM.screenStep / 5.75,
		loud: [
			[second, 1.6],
			[third - 0.24, 1.6],
			[third - 0.2, 0.06],
			[third, 0.06],
		],
		open: [
			[second, 11000],
			[third, 11000],
		],
	},
	{
		song: ELECTRO,
		bar: 43,
		at: third,
		until: FILM.timingsAt + 0.6,
		length: FILM.screenStep / 6,
		loud: [
			[third, 1.9],
			[FILM.timingsAt - 0.4, 1.9],
			[FILM.timingsAt + 0.6, 0],
		],
		open: [
			[third, FULL],
			[FILM.timingsAt - 1, FULL],
			[FILM.timingsAt + 0.5, 220],
		],
	},
	// 걸린 시간. 비트가 빠지고 가라앉는다. 손을 떼면 더 멀어진다.
	{
		song: ELECTRO,
		bar: 71,
		at: FILM.timingsAt,
		until: FILM.closeAt + 0.4,
		length: 2,
		loud: [
			[FILM.timingsAt, 0],
			[FILM.timingsAt + 0.6, 0.62],
			[SELF_AT - 0.1, 0.8],
			[SELF_AT + 0.1, 0.4],
			[FILM.closeAt - 0.2, 0.5],
			[FILM.closeAt + 0.4, 0],
		],
		open: [
			[FILM.timingsAt, 700],
			[SELF_AT - 0.1, 2800],
			[SELF_AT + 0.1, 480],
			[FILM.closeAt, 700],
		],
		echo: 0.35,
	},
	// 새벽. 곡이 잦아드는 끝부분만 멀리서 들린다.
	{
		song: ELECTRO,
		bar: 83,
		at: FILM.closeAt,
		until: FILM.extraAt + 1.1,
		length: 2.1,
		loud: [
			[FILM.closeAt, 0],
			[FILM.closeAt + 1, 0.8],
			[FILM.askAt, 1.4],
			[FILM.extraAt - 0.5, 2.6],
			[FILM.extraAt + 1.1, 0],
		],
		open: [
			[FILM.closeAt, 900],
			[FILM.extraAt, 6000],
		],
		floor: [
			[FILM.closeAt, 120],
			[FILM.extraAt, 160],
		],
		echo: 0.9,
	},
	// 덤. 첫 곡이 가볍게 돌아온다. 여섯 마디가 한 바퀴이고, 무언가 솟을 때마다 마디의 첫 박이 온다.
	...[-1, 0, 1, 2].map((lap): Clip => {
		const at = FILM.extraAt + EXTRA_POP + lap * SPAN;

		return {
			song: HIPHOP,
			bar: 12,
			at,
			since: Math.max(at, FILM.extraAt),
			until: at + SPAN,
			length: EXTRA_STEP / 2,
			loud: [
				[FILM.extraAt, 0.2],
				[FILM.extraAt + EXTRA_POP - 0.01, 0.4],
				[FILM.extraAt + EXTRA_POP, 0.46],
			],
			open: [
				[FILM.extraAt, 300],
				[FILM.extraAt + EXTRA_POP - 0.01, 3000],
				[FILM.extraAt + EXTRA_POP, 9000],
			],
		};
	}),
];

CLIPS.forEach(playClip);

/* ------------------------------------------------------------------ 효과음 -- */

interface Sample {
	side: Float32Array;
	/** 가장 큰 값이 1이 되게 맞추는 배수. */
	fit: number;
	/** 소리가 실제로 시작되는 자리(표본). 앞의 빈틈을 잘라 타격에 맞춘다. */
	start: number;
}

const sample = (name: string): Sample => {
	const side = load(name)[0];
	const top = side.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

	return { side, fit: 1 / top, start: Math.max(0, side.findIndex((value) => Math.abs(value) > top * 0.2) - 60) };
};

/** 녹음을 speed 빠르기로 읽는다. 느리면 낮고 크게 들린다. */
const cut =
	({ side, fit, start }: Sample, speed: number, length: number): Voice =>
	(since) =>
		readAt(side, start + since * speed * RATE) * fit * clamp01((length - since) / (length * 0.4));

/** 젖은 것이 으깨지는 녹음. "뿌직"의 몸통이다. */
const WET = ['wet-3.flac', 'wet-6.flac', 'wet-4.flac', 'wet-7.flac'].map(sample);
const ROCK = ['rock-1.flac', 'rock-2.flac', 'rock-3.flac'].map(sample);
const KEYS = Array.from({ length: 12 }, (_, index) => sample(`key-${index + 1}.flac`));

/** 바닥을 치는 소리. 살짝 찌그러뜨려 작은 스피커에서도 들리게 한다. */
const thump =
	(heavy: number): Voice =>
	(since) =>
		Math.tanh(
			2.4 * Math.sin(TAU * (42 * since + 2.6 * (1 - Math.exp(-since * 26)))) * Math.exp((-since * 6) / heavy),
		) *
		clamp01(since / 0.002) *
		0.8;

/** 심장 소리. 두 번 낮게 친다. */
const heart: Voice = (since) =>
	[0, 0.24].reduce((sum, at, index) => {
		const gap = since - at;
		const beat = Math.sin(TAU * (48 * gap + 0.9 * (1 - Math.exp(-gap * 40)))) * Math.exp(-gap * 15);

		return gap < 0 ? sum : sum + Math.tanh(2 * beat) * (index ? 0.6 : 1) * clamp01(gap / 0.004);
	}, 0);

/** 치솟는 바람. 끝에서 뚝 끊겨 다음 타격을 당긴다. */
const riser = (length: number, seed: number): Voice => {
	const hiss = noise(seed);
	const tone = filter();

	return (since) => {
		const part = since / length;

		return tone(hiss(), 300 * 2 ** (part * 4.6), 1.6).band * part ** 2.4 * clamp01((length - since) / 0.015);
	};
};

/** 덤에 걸리는 소리는 바퀴마다 똑같이 되풀이한다. */
const laps = (at: number) => (at < FILM.extraAt - 0.001 ? [at] : [at, at + SPAN, at + SPAN * 2]);
const pops = Array.from(
	{ length: Math.round(SPAN / EXTRA_STEP) },
	(_, index) => FILM.extraAt + index * EXTRA_STEP + EXTRA_POP,
);

[...HITS, ...pops].forEach((at, index) => {
	const isEnter = at === FILM.makeAt || at === FILM.restartAt;
	const isScreen = at >= first && at < FILM.timingsAt;
	const isExtra = at >= FILM.extraAt;
	const key = KEYS[0];
	const splat = WET[index % WET.length];
	const rock = ROCK[index % ROCK.length];
	const size = isScreen ? 1.35 : isExtra ? 0.7 : 1;

	laps(at).forEach((when) => {
		put(when, 1.6, thump(isEnter ? 2.2 : size), LEVEL.thump * (isEnter ? 1.15 : size), 0, isEnter ? 0.5 : 0.1);

		if (isEnter && key) {
			put(when, 0.28, cut(key, 0.75, 0.28), LEVEL.typing * 3.2, 0.1, 0.8);
		} else if (splat && rock) {
			const pan = index % 2 ? 0.2 : -0.2;

			put(when, 0.55 * size, cut(splat, 0.9 / size ** 0.5, 0.55 * size), LEVEL.squish * size, pan, 0.14);
			put(when + 0.04, 0.8, cut(rock, 0.72 / size ** 0.5, 0.8), LEVEL.debris * size, -pan, 0.25);
		}
	});
});

// 정적 속에서 점점 빨라지는 심장. 엔터 앞에서 멎는다.
[
	[FILM.voidAt + 0.8, FILM.voidAt + 1.9, FILM.voidAt + 2.8, FILM.voidAt + 3.45],
	[FILM.outAt + 1.9, FILM.outAt + 2.8, FILM.outAt + 3.6, FILM.outAt + 4.3, FILM.outAt + 4.9],
].forEach((beats) =>
	beats.forEach((at, index) => put(at, 0.7, heart, LEVEL.heart * (0.6 + 0.4 * (index / beats.length)), 0, 0.2)),
);

// 치솟는 바람은 크게 바뀌는 순간 앞에만 쓴다.
(
	[
		[FILM.makeAt, 1.8, 0.7],
		[FILM.outAt, 3, 0.9],
		[FILM.restartAt, 2.4, 1],
		[first, 2.6, 1],
		[second, 1.6, 0.8],
		[third, 2.2, 1.1],
		[FILM.extraAt + EXTRA_POP, 2.6, 0.5],
	] as const
).forEach(([at, length, loud], index) =>
	put(at - length, length, riser(length, index + 5), LEVEL.riser * loud, 0, 0.3),
);

/** 타자 소리의 크기. 방이 주인공일 때만 또렷하고, 음악이 깔리면 뒤로 물러난다. */
const typingAt = (time: number) =>
	track(
		[
			[0, 0.7],
			[FILM.voidAt, 1],
			[FILM.makeAt, 0.6],
			[drop - 0.1, 0.5],
			[drop, 0.16],
			[FILM.timingsAt, 0.16],
			[FILM.timingsAt + 1, 0.55],
			[SELF_AT - 0.2, 0.55],
			[SELF_AT + 0.2, 1],
			[FILM.closeAt, 0.8],
			[FILM.closeAt + 1, 0],
			[FILM.extraAt - 0.01, 0],
			[FILM.extraAt, 0.16],
		],
		time,
	);

const rhythm = noise(77);

for (let at = 0.3; at < FILM.duration; at += 0.075 + Math.abs(rhythm()) ** 2 * 0.2) {
	// 청년이 손을 뗀 뒤에는 키보드가 혼자 친다. 그때도 소리는 난다.
	const busy = at >= SELF_AT && at < FILM.closeAt ? 1 : Math.min(furyAt(at), 1);
	const loud = LEVEL.typing * busy * typingAt(at) * (0.45 + 0.55 * Math.abs(rhythm()));
	const key = KEYS[Math.floor(Math.abs(rhythm()) * KEYS.length) % KEYS.length];

	if (loud > 0.002 && key) {
		laps(at).forEach((when) => put(when, 0.2, cut(key, 1, 0.2), loud, 0.12, 0.12));
	}
}

// 타격 순간에는 음악이 잠깐 물러선다.
const strikes = [...HITS, ...pops].flatMap((at) => laps(at)).sort((left, right) => left - right);

for (let i = 0, next = 0; i < LENGTH; i += 1) {
	const time = i / RATE;

	while ((strikes[next] ?? Infinity) <= time) {
		next += 1;
	}

	const gain = 1 - 0.3 * Math.exp(((strikes[next - 1] ?? -Infinity) - time) * 7);

	music[0][i] = (music[0][i] ?? 0) * gain;
	music[1][i] = (music[1][i] ?? 0) * gain;
}

/* -------------------------------------------------------------------- 잔향 -- */

const reverb = (input: Float32Array, spread: number) => {
	const out = new Float32Array(LENGTH);

	[1557, 1617, 1491, 1422, 1277, 1356].forEach((size) => {
		const ring = new Float32Array(size + spread);
		let dull = 0;

		for (let i = 0; i < LENGTH; i += 1) {
			const spot = i % ring.length;
			const back = ring[spot] ?? 0;

			dull = back * 0.72 + dull * 0.28;
			ring[spot] = (input[i] ?? 0) + dull * 0.84;
			out[i] = (out[i] ?? 0) + back / 6;
		}
	});
	[225, 556, 441].forEach((size) => {
		const ring = new Float32Array(size + spread);

		for (let i = 0; i < LENGTH; i += 1) {
			const spot = i % ring.length;
			const back = ring[spot] ?? 0;
			const value = out[i] ?? 0;

			ring[spot] = value + back * 0.5;
			out[i] = back - value * 0.5;
		}
	});

	return out;
};

const room = [reverb(wet[0], 0), reverb(wet[1], 23)] as const;

/* -------------------------------------------------------------------- 저장 -- */

const mixed = ([0, 1] as const).map((side) => {
	const out = new Float32Array(LENGTH);

	for (let i = 0; i < LENGTH; i += 1) {
		const raw = (music[side][i] ?? 0) * LEVEL.music + (effects[side][i] ?? 0) + (room[side][i] ?? 0) * 0.6;

		// 한도에 닿기 전에 둥글게 눌러 찢어지는 소리를 막는다.
		out[i] = Math.tanh(raw * 1.1) * 0.86 * ramp(i / RATE, 0, 0.5);
	}

	return out;
});

const from = Math.round(FILM.duration * RATE);
const lap = Math.round(SPAN * RATE);
let seam = 0;
// tanh를 거친 값은 0.86을 넘지 못한다. 한도 근처(0.83, 눌리기 전 약 1.8)에 닿은 비율로 과하게 눌렀는지 본다.
let pressed = 0;
let peak = 0;

mixed.forEach((side) => {
	for (let i = 0; i < SPARE * RATE - 2; i += 1) {
		seam = Math.max(seam, Math.abs((side[from + i] ?? 0) - (side[from + lap + i] ?? 0)));
	}

	side.forEach((value) => {
		peak = Math.max(peak, Math.abs(value));
		pressed += Math.abs(value) > 0.83 ? 1 : 0;
	});
});

if (seam > 0.01 || pressed > LENGTH * 0.001) {
	throw new Error(`소리가 조건에 맞지 않는다. 이음매 차이 ${seam.toFixed(4)}, 눌린 표본 ${pressed}`);
}

const wave = Buffer.alloc(44 + LENGTH * 4);

wave.write('RIFF', 0);
wave.writeUInt32LE(36 + LENGTH * 4, 4);
wave.write('WAVEfmt ', 8);
wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20);
wave.writeUInt16LE(2, 22);
wave.writeUInt32LE(RATE, 24);
wave.writeUInt32LE(RATE * 4, 28);
wave.writeUInt16LE(4, 32);
wave.writeUInt16LE(16, 34);
wave.write('data', 36);
wave.writeUInt32LE(LENGTH * 4, 40);

for (let i = 0; i < LENGTH; i += 1) {
	wave.writeInt16LE(Math.round((mixed[0]?.[i] ?? 0) * 32767), 44 + i * 4);
	wave.writeInt16LE(Math.round((mixed[1]?.[i] ?? 0) * 32767), 46 + i * 4);
}

const draft = 'public/audio/film.wav';

mkdirSync('public/audio', { recursive: true });
writeFileSync(draft, wave);

// 변환이 실패해도 25MB짜리 WAV가 public/에 남아 배포되지 않게 지운다.
try {
	execFileSync('ffmpeg', [
		...['-y', '-loglevel', 'error', '-i', draft],
		...['-c:a', 'libmp3lame', '-b:a', '128k', 'public/audio/film.mp3'],
	]);
} finally {
	rmSync(draft);
}

process.stdout.write(
	`public/audio/film.mp3 ${(LENGTH / RATE).toFixed(1)}초, 이음매 차이 ${seam.toFixed(5)}, 최대 ${peak.toFixed(3)}, 눌린 표본 ${pressed}\n`,
);
