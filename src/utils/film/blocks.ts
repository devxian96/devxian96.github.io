import {
	BoxGeometry,
	Float32BufferAttribute,
	InstancedBufferAttribute,
	InstancedMesh,
	Matrix4,
	Quaternion,
	Vector3,
} from 'three';
import { ink } from '@/utils/film/ink';
import { chance, clamp01 } from '@/utils/film/math';
import { LOT, STREET, TOWERS } from '@/utils/film/story';

/**
 * 이름 없는 건물의 배치와, 모든 건물에 붙는 뼈대(발코니, 난간, 처마, 옥상).
 * 창은 ink.ts의 TOWER 셰이더가 그리고, 튀어나온 것은 여기서 상자로 붙인다. 둘 다 층고 2.5와 같은 칸 나누기를 쓴다.
 */

/** 0 판상형 아파트, 1 사무 빌딩, 2 상가, 3 네 면이 모두 앞면인 탑상형 아파트. */
export type Kind = 0 | 1 | 2 | 3;

const FLOOR = 2.5;
/** 큰길과 만나는 길들. 전철은 그중 하나 위로 지난다. */
export const JUNCTIONS = [-28, -56, -72, -105] as const;
export const RAIL = -56;

export const orderAt = (depth: number) => clamp01((-depth - 22) / 190) * 0.62;

export interface Body {
	left: number;
	depth: number;
	wide: number;
	deep: number;
	tall: number;
	/** 벽 색과 창 무늬를 고르는 0~1. */
	seed: number;
	/** 솟는 차례. 늘 서 있어야 하면 음수로 둔다. */
	order: number;
	kind: Kind;
}

export interface Block extends Body {
	/** 길가의 낮은 상가. */
	near: boolean;
	/** 위로 갈수록 좁아지는 층. [너비 비율, 높이 비율]. 전부 땅에서 시작해 함께 솟는다. */
	tiers: readonly (readonly [number, number])[];
}

const PLAIN = [[1, 1]] as const;
const STEPPED = [[1, 0.6], [0.72, 1]] as const; // prettier-ignore
const SPIRED = [[1, 0.5], [0.74, 0.8], [0.46, 1]] as const; // prettier-ignore

const storeys = (count: number) => Math.round(count) * FLOOR + 0.6;
const floorsOf = (tall: number) => Math.floor((tall - 0.4) / FLOOR);

/** 길가 상가. 큰길을 바라보고 한 줄로 선다. */
const shopAt = (index: number, side: number): Block => {
	const depth = -20 - chance(index * 3) * 104;
	const wide = 5.4 + Math.floor(chance(index * 13) * 2) * 2.7;

	return {
		left: side * (10.7 + chance(index * 7) * 0.7 + wide / 2),
		depth,
		wide,
		deep: 5.4 + Math.floor(chance(index * 17) * 2) * 2.7,
		tall: storeys(2 + chance(index * 11) * 2),
		seed: chance(index),
		order: orderAt(depth) + chance(index * 19) * 0.16,
		kind: 2,
		near: true,
		tiers: PLAIN,
	};
};

/** 아파트 단지. 네 동이 한 묶음이라 색과 높이가 같다. */
const flatAt = (index: number, side: number): Block => {
	const place = index % 4;
	const estate = index - place;
	const wide = 13.2 + Math.floor(chance(estate * 13) * 3) * 3.3;
	const depth = -26 - chance(estate * 3) * 176 - Math.floor(place / 2) * 15;

	return {
		left: side * (21 + wide / 2 + chance(estate * 7) ** 1.4 * 92 + (place % 2) * (wide + 3)),
		depth,
		wide,
		deep: 6.4,
		tall: storeys(8 + chance(estate * 11) ** 1.5 * 12),
		seed: chance(estate),
		order: orderAt(depth) + chance(index * 19) * 0.12,
		kind: 0,
		near: false,
		tiers: PLAIN,
	};
};

const officeAt = (index: number, side: number): Block => {
	const depth = -22 - chance(index * 3) * 190;
	const shape = chance(index * 31);
	const small = shape < 0.3;

	return {
		left: side * (26 + chance(index * 7) ** 1.4 * 105),
		depth,
		wide: 6 + Math.floor(chance(index * 13) * 4) * 2,
		tall: storeys(small ? 3 + shape * 12 : 6 + chance(index * 11) ** 1.8 * 18),
		deep: 6 + Math.floor(chance(index * 17) * 4) * 2,
		seed: chance(index),
		order: orderAt(depth) + chance(index * 19) * 0.22,
		kind: small ? 2 : 1,
		near: false,
		tiers: small ? PLAIN : shape < 0.7 ? STEPPED : SPIRED,
	};
};

/** 겹치지 않게 자리를 잡은 이름 없는 건물들. 먼저 온 건물이 자리를 갖는다. */
export const planBlocks = (): readonly Block[] => {
	const taken: Pick<Body, 'left' | 'depth' | 'wide' | 'deep'>[] = [
		...TOWERS.map(({ left, depth, wide }) => ({ left, depth, wide: wide + 2, deep: wide + 2 })),
		// 날개가 도는 둥근 광고판과 길 끝의 빈 땅.
		{ left: -17, depth: -80.5, wide: 17, deep: 17 },
		{ left: 0, depth: LOT, wide: 38, deep: 34 },
	];

	return Array.from({ length: 760 }, (_, index) => {
		const side = index % 2 ? 1 : -1;
		const turn = Math.floor(index / 4) % 4;

		// 네 개씩 끊어 상가, 단지, 단지, 사무 빌딩을 번갈아 놓는다. 단지의 네 동은 같은 쪽에 선다.
		if (turn === 0) {
			return shopAt(index, side);
		}

		return turn === 3 ? officeAt(index, side) : flatAt(index, turn === 1 ? 1 : -1);
	}).filter((block) => {
		const free =
			taken.every(
				(other) =>
					Math.abs(block.left - other.left) > (block.wide + other.wide) / 2 + 1 ||
					Math.abs(block.depth - other.depth) > (block.deep + other.deep) / 2 + 1.6,
			) && JUNCTIONS.every((road) => Math.abs(block.depth - road) > block.deep / 2 + (road === RAIL ? 3 : 1.6));

		if (free) {
			taken.push(block);
		}

		return free;
	});
};

/** 상자의 재질. ink.ts의 TRIM 셰이더가 번호로 색을 고른다. */
export const TONE = { stone: 0, wall: 1, steel: 2, rail: 3, unit: 4, pink: 5, sky: 6, leaf: 7, walk: 8 } as const;

/** 상자 하나. [x, 바닥에서 잰 가운데 높이, z, 너비, 높이, 깊이], 재질, 색 씨앗, 솟는 차례. */
export interface Beam {
	box: readonly [number, number, number, number, number, number];
	tone: number;
	seed: number;
	order: number;
}

/** 상자를 한 번에 그린다. `base`는 바닥의 높이다. */
export const raise = (beams: readonly Beam[], base: number) => {
	const geometry = new BoxGeometry(1, 1, 1);
	const mesh = new InstancedMesh(geometry, ink('#4a3bb0', { kind: 'TRIM' }), beams.length);
	const place = new Matrix4();
	const still = new Quaternion();
	const spot = new Vector3();
	const size = new Vector3();

	beams.forEach(({ box: [left, lift, depth, wide, tall, deep] }, index) => {
		mesh.setMatrixAt(index, place.compose(spot.set(left, base + lift, depth), still, size.set(wide, tall, deep)));
	});
	geometry.setAttribute(
		'aTower',
		new InstancedBufferAttribute(
			new Float32Array(beams.flatMap(({ seed, order, tone }) => [seed, order, tone])),
			3,
		),
	);
	mesh.frustumCulled = false;

	return mesh;
};

/** 건물 한 채의 몸통. `aSize`로 크기를 넘겨 셰이더가 칸을 나눈다. */
export const towerBox = (seed: number, kind: number, size: readonly [number, number, number]) => {
	const geometry = new BoxGeometry(1, 1, 1);
	const fill = (values: readonly number[]) =>
		new Float32BufferAttribute(Array.from({ length: 24 }, () => values).flat(), 3);

	geometry.setAttribute('aTower', fill([seed, -9, kind]));
	geometry.setAttribute('aSize', fill(size));

	return geometry;
};

type Face = 'front' | -1 | 1;

/** 벽 한 면에 상자를 놓는 붓. 벽을 따라 `along`, 바닥에서 `lift`, 벽 밖으로 `out`만큼 떨어뜨린다. */
const brush = ({ left, depth, wide, deep, seed, order }: Body, face: Face) => ({
	breadth: face === 'front' ? wide : deep,
	put: (tone: number, along: number, lift: number, out: number, long: number, tall: number, thick: number): Beam => ({
		box:
			face === 'front'
				? [left + along, lift, depth + deep / 2 + out, long, tall, thick]
				: [left + face * (wide / 2 + out), lift, depth + along, thick, tall, long],
		tone,
		seed,
		order,
	}),
});

const { stone, wall, steel, rail, unit, pink, sky, leaf } = TONE;

/** 발코니가 층층이 달린 면. 바닥판, 난간, 호 사이의 세로 벽. `rich`면 실외기와 화분, 빨래까지 놓는다. */
const balconies = (body: Body, face: Face, from: number, rich: boolean): Beam[] => {
	const { breadth, put } = brush(body, face);
	const bays = Math.max(1, Math.round(breadth / 3.3));
	const bay = breadth / bays;
	const floors = floorsOf(body.tall);
	const high = (floors - from) * FLOOR;
	const reach = rich ? 1.05 : 0.8;

	const clutter = (floor: number, place: number) => {
		const luck = chance(body.seed * 1000 + floor * 31 + place * 7 + (face === 'front' ? 0 : 500));
		const along = -breadth / 2 + (place + 0.5) * bay;
		const lift = floor * FLOOR;

		if (luck < 0.26) {
			// 난간 밖에 매단 실외기와 받침.
			return [
				put(unit, along + 0.5, lift + 0.55, reach + 0.27, 1, 0.74, 0.46),
				put(steel, along + 0.62, lift + 0.55, reach + 0.51, 0.52, 0.52, 0.04),
				put(steel, along + 0.5, lift + 0.12, reach + 0.27, 1.1, 0.08, 0.5),
			];
		}

		if (luck < 0.4) {
			return ([pink, sky, stone] as const).map((tone, cloth) =>
				put(tone, along - 0.8 + cloth * 0.7, lift + 1.62, 0.72, 0.48, 0.66 + chance(luck + cloth) * 0.3, 0.05),
			);
		}

		return luck < 0.56
			? [-0.7, 0, 0.7].map((aside) => put(leaf, along + aside, lift + 1.18, reach - 0.12, 0.5, 0.36, 0.3))
			: [];
	};

	return [
		...Array.from({ length: bays + 1 }, (_, index) =>
			put(wall, -breadth / 2 + index * bay, from * FLOOR + high / 2, reach / 2, 0.16, high, reach),
		),
		...Array.from({ length: floors - from }, (_, index) => {
			const lift = (from + index) * FLOOR;

			return [
				put(stone, 0, lift, reach / 2, breadth + 0.2, 0.17, reach + 0.1),
				put(rail, 0, lift + 0.55, reach - 0.04, breadth, 0.92, 0.07),
				...(rich ? Array.from({ length: bays }, (__, place) => clutter(from + index, place)).flat() : []),
			];
		}).flat(),
	];
};

/** 유리벽 빌딩의 면. 층마다 띠, 칸마다 튀어나온 세로 살. */
const curtain = (body: Body, face: Face, from: number, rich: boolean): Beam[] => {
	const { breadth, put } = brush(body, face);
	const bays = Math.max(1, Math.round(breadth / 2));
	const floors = floorsOf(body.tall);
	const high = (floors - from) * FLOOR + 0.6;

	return [
		...Array.from({ length: bays + 1 }, (_, index) => index)
			.filter((index) => rich || index % 2 === 0)
			.map((index) => {
				const end = index % bays === 0;

				return put(end ? stone : steel, -breadth / 2 + index * (breadth / bays), from * FLOOR + high / 2, 0.17, end ? 0.5 : 0.13, high, 0.36); // prettier-ignore
			}),
		...Array.from({ length: floors - from }, (_, index) => index)
			.filter((index) => rich || index % 4 === 0)
			.map((index) => {
				const ledge = index % 5 === 0;

				return put(stone, 0, (from + index) * FLOOR + 0.28, 0.1, breadth + 0.3, ledge ? 0.56 : 0.34, ledge ? 0.7 : 0.2); // prettier-ignore
			}),
	];
};

/** 상가의 면. 층마다 처마와 창틀, 벽에 매단 실외기, 배관. */
const stores = (body: Body, face: Face, from: number, rich: boolean): Beam[] => {
	const { breadth, put } = brush(body, face);
	const bays = Math.max(1, Math.round(breadth / 2.7));
	const bay = breadth / bays;

	const frame = (floor: number, place: number) => {
		const along = -breadth / 2 + (place + 0.5) * bay;
		const lift = floor * FLOOR;
		const luck = chance(body.seed * 900 + floor * 13 + place * 5 + (face === 'front' ? 0 : 300));

		return [
			put(stone, along, lift + 0.64, 0.12, bay - 0.55, 0.14, 0.3),
			...(rich || luck < 0.5 ? [put(stone, along, lift + 2.2, 0.1, bay - 0.55, 0.12, 0.22)] : []),
			...(luck < 0.32
				? [
						put(unit, along + 0.3, lift + 0.42, 0.42, 0.95, 0.66, 0.46),
						put(steel, along + 0.4, lift + 0.42, 0.66, 0.46, 0.46, 0.04),
					]
				: []),
		];
	};

	return [
		put(steel, breadth / 2 - 0.25, body.tall / 2, 0.1, 0.14, body.tall, 0.16),
		...Array.from({ length: floorsOf(body.tall) - from }, (_, index) => [
			put(stone, 0, (from + index) * FLOOR + 0.08, 0.14, breadth + 0.3, 0.2, 0.36),
			...Array.from({ length: bays }, (__, place) => frame(from + index, place)).flat(),
		]).flat(),
	];
};

/** 옥탑이 가운데에서 비켜선 거리. 물탱크와 안테나가 그 위에 선다. */
export const atticAt = ({ wide, seed }: Pick<Body, 'wide' | 'seed'>) =>
	(chance(seed * 77) - 0.5) * Math.max(wide - 5, 0) * 0.7;

/** 옥상. 난간을 두르고 옥탑을 얹는다. */
const roof = ({ left, depth, wide, deep, tall, seed, order }: Body): Beam[] => {
	const put = (
		tone: number,
		aside: number,
		lift: number,
		back: number,
		long: number,
		high: number,
		thick: number,
	) => ({
		box: [left + aside, tall + lift, depth + back, long, high, thick] as const,
		tone,
		seed,
		order,
	});
	const aside = atticAt({ wide, seed });
	const free = (aside > 0 ? -1 : 1) * (wide / 2 - 1.5);

	return [
		...[-1, 1].flatMap((side) => [
			put(stone, 0, 0.36, (side * deep) / 2, wide + 0.4, 0.84, 0.28),
			put(stone, (side * wide) / 2, 0.36, 0, 0.28, 0.84, deep + 0.4),
		]),
		put(wall, aside, 1.3, 0, Math.min(3.2, wide * 0.5), 2.6, Math.min(3, deep * 0.5)),
		put(stone, aside, 2.7, 0, Math.min(3.7, wide * 0.58), 0.22, Math.min(3.5, deep * 0.58)),
		// 옥탑 반대편의 실외기.
		...(wide > 7 ? [-0.9, 0.7].map((back) => put(unit, free, 0.6, back, 1.1, 1.1, 0.8)) : []),
	];
};

const SKINS = { 0: balconies, 1: curtain, 2: stores, 3: balconies } as const;

/** 건물 한 채의 뼈대. 카메라는 늘 큰길에서 -z를 보므로 앞면(+z)과 큰길 쪽 면만 꾸민다. `from`층부터 붙인다. */
export const dress = (body: Body, road: -1 | 1, from: number, rich: boolean): Beam[] => [
	...SKINS[body.kind](body, 'front', from, rich),
	...(body.kind === 0 ? [] : SKINS[body.kind](body, road, from, rich)),
	...roof(body),
];

/** 발코니까지 형상으로 붙이는 거리. 더 먼 건물은 셰이더 그림에 맡긴다. */
export const isClose = ({ left, depth }: Body) => Math.abs(left) < 78 && depth > -150;

/** 이름 없는 건물 전부. 몸통 상자 한 번, 붙인 상자 한 번으로 그린다. */
export const buildBlocks = (blocks: readonly Block[]) => {
	const bodies = blocks.flatMap((block) =>
		block.tiers.map(([spread, high]) => ({
			...block,
			wide: block.wide * spread,
			deep: block.deep * spread,
			tall: block.tiers.length > 1 ? storeys((block.tall * high) / FLOOR) : block.tall,
		})),
	);
	const geometry = new BoxGeometry(1, 1, 1);
	const mesh = new InstancedMesh(geometry, ink('#4a3bb0', { kind: 'TOWER' }), bodies.length);
	const place = new Matrix4();
	const spread = (pick: (body: Body) => readonly number[]) =>
		new InstancedBufferAttribute(new Float32Array(bodies.flatMap((body) => pick(body))), 3);

	bodies.forEach(({ left, depth, wide, deep, tall }, index) => {
		mesh.setMatrixAt(index, place.makeScale(wide, tall, deep).setPosition(left, STREET + tall / 2, depth));
	});
	// 종류의 소수부 0.5는 발코니를 형상으로 붙였다는 표시다.
	geometry.setAttribute(
		'aTower',
		spread((body) => [body.seed, body.order, body.kind + (isClose(body) ? 0.5 : 0)]),
	);
	geometry.setAttribute(
		'aSize',
		spread(({ wide, tall, deep }) => [wide, tall, deep]),
	);
	mesh.frustumCulled = false;

	return [
		mesh,
		raise(
			bodies.flatMap((body) =>
				isClose(body) ? dress(body, body.left > 0 ? -1 : 1, body.near ? 1 : 0, false) : roof(body),
			),
			STREET,
		),
	];
};
