import {
	BoxGeometry,
	CylinderGeometry,
	Group,
	IcosahedronGeometry,
	InstancedBufferAttribute,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
	SphereGeometry,
	TorusGeometry,
} from 'three';
import type { BufferGeometry, ShaderMaterial, Texture } from 'three';
import { FILM } from '@/constants/film';
import { atticAt, JUNCTIONS, orderAt, RAIL, raise, TONE } from '@/utils/film/blocks';
import type { Beam, Block } from '@/utils/film/blocks';
import { city, dial, ink } from '@/utils/film/ink';
import { backOut, chance, clamp01, ramp } from '@/utils/film/math';
import { fuse, slab, turned, wedge } from '@/utils/film/shapes';
import { lettering, paper } from '@/utils/film/sheets';
import { STREET, toolHit, TOWERS } from '@/utils/film/story';

/**
 * 도시의 소품. 가로등, 나무, 사람, 옥상, 고가 전철, 비행선, 별, 새.
 * 빈 땅에서 시작하는 이야기라 처음에는 아무것도 없고, 전부 건물과 같은 차례로 솟는다.
 */

/** 보도의 높이. */
const CURB = 0.16;
const PEOPLE = 46;
const BIRDS = 15;
const STARS = 150;

interface Spot {
	left: number;
	depth: number;
	order: number;
	/** 밑에 깔린 건물의 높이. 건물이 솟는 만큼 함께 올라간다. */
	tall?: number;
	turn?: number;
	/** 너비, 높이, 깊이를 따로 늘린다. */
	size?: readonly [number, number, number];
}

/** 같은 물건을 여러 자리에 심는다. 도시가 자란 만큼만 솟는다. */
const sow = (parts: readonly (readonly [BufferGeometry, ShaderMaterial])[], spots: readonly Spot[]) => {
	const root = new Group();
	const dummy = new Object3D();
	const meshes = parts.map(([geometry, material]) => new InstancedMesh(geometry, material, spots.length));
	let last = -1;

	meshes.forEach((mesh) => {
		mesh.frustumCulled = false;
	});
	root.add(...meshes);

	const pose = (grown: number) => {
		if (grown === last) {
			return;
		}

		last = grown;
		// 솟기 전에는 점으로 접힌 채 칸마다 그려지지 않게 통째로 숨긴다.
		root.visible = grown > 0;
		spots.forEach(({ left, depth, order, tall = 0, turn = 0, size = [1, 1, 1] }, index) => {
			const rise = clamp01((grown - order) * 8);

			dummy.position.set(left, STREET + tall * rise, depth);
			dummy.rotation.y = turn;
			dummy.scale.set(...size).multiplyScalar(Math.max(rise, 0.0001));
			dummy.updateMatrix();
			meshes.forEach((mesh) => mesh.setMatrixAt(index, dummy.matrix));
		});
		meshes.forEach((mesh) => {
			mesh.instanceMatrix.needsUpdate = true;
		});
	};

	return { root, pose };
};

/** 길바닥과 길가. 중앙선, 횡단보도, 가로등, 나무. */
const buildStreet = (lamp: ShaderMaterial) => {
	const cream = ink('#f4ead6');
	const steel = ink('#1d1740');
	const along = (count: number, from: number, step: number, left: number, turn = 0): Spot[] =>
		Array.from({ length: count }, (_, index) => {
			const depth = from - index * step;

			// 큰길 밖에 서는 것은 보도 위에 선다.
			return { left, depth, order: orderAt(depth), turn, tall: left ? CURB : 0 };
		});

	return [
		sow([[new BoxGeometry(0.22, 0.04, 1.9).translate(0, 0.08, 0), cream]], along(32, -10, 4, 0)),
		sow(
			[[new BoxGeometry(0.75, 0.04, 2.3).translate(0, 0.08, 0), cream]],
			JUNCTIONS.flatMap((depth) =>
				Array.from({ length: 10 }, (_, index) => ({
					left: -6.75 + index * 1.5,
					depth: depth + 2.6,
					order: orderAt(depth),
				})),
			),
		),
		sow(
			[
				[
					fuse(
						turned([[0.3, 0], [0.3, 0.16], [0.17, 0.3], [0.13, 0.9], [0.075, 1], [0.06, 5]], 12), // prettier-ignore
						new TorusGeometry(0.62, 0.055, 8, 14, Math.PI / 2).translate(-0.62, 5, 0),
						new BoxGeometry(0.75, 0.11, 0.11).translate(-0.95, 5.62, 0),
						slab(0.95, 0.16, 0.42, 0.06).translate(-1.35, 5.6, 0),
					),
					steel,
				],
				[slab(0.75, 0.1, 0.32, 0.04).translate(-1.35, 5.49, 0), lamp],
			],
			[...along(13, -14, 9, 8.95), ...along(13, -18.5, 9, -8.95, Math.PI)],
		),
		sow(
			[
				[
					fuse(
						new CylinderGeometry(0.08, 0.15, 1.7, 9).translate(0, 0.85, 0),
						new CylinderGeometry(0.04, 0.06, 0.9, 7).rotateZ(-0.7).translate(0.27, 1.75, 0),
						new CylinderGeometry(0.04, 0.06, 0.8, 7).rotateZ(0.8).translate(-0.27, 1.65, 0.05),
						slab(1.1, 0.16, 1.1, 0.05).translate(0, 0.08, 0),
					),
					steel,
				],
				[
					// 크기가 다른 잎 뭉치 여섯.
					fuse(
						...[
							[0, 2.75, 0, 0.72],
							[0.52, 2.3, 0.12, 0.56],
							[-0.5, 2.2, 0.18, 0.58],
							[0.08, 2.15, 0.5, 0.5],
							[-0.05, 2.3, -0.5, 0.55],
							[0.2, 3.2, -0.05, 0.44],
						].map(([left = 0, lift = 0, depth = 0, size = 1]) =>
							new IcosahedronGeometry(size, 1).scale(1, 0.86, 1).translate(left, lift, depth),
						),
					),
					ink('#1fa38c'),
				],
			],
			[...along(13, -18.5, 9, 9.05), ...along(13, -14, 9, -9.05)],
		),
	];
};

/** 이름 없는 건물들의 옥탑 위. 상가에는 물탱크, 사무 빌딩에는 안테나, 아파트에는 피뢰침이 선다. */
const buildRoofs = (blocks: readonly Block[], beacon: ShaderMaterial) => {
	const steel = ink('#241a5c');
	const spots = (kind: number): Spot[] =>
		blocks
			.filter((block) => block.kind === kind)
			.map(({ tiers, ...block }) => {
				const wide = block.wide * (tiers[tiers.length - 1]?.[0] ?? 1);

				return {
					left: block.left + atticAt({ wide, seed: block.seed }),
					depth: block.depth,
					order: block.order,
					tall: block.tall + 2.8,
				};
			});

	return [
		sow(
			[
				[turned([[0, 0.35], [0.95, 0.35], [1, 1.1], [0.95, 1.95], [0.5, 2.3], [0, 2.34]], 14), ink('#ffc23d')], // prettier-ignore
				[
					fuse(
						...[0.75, 1.15, 1.55].map((lift) =>
							new TorusGeometry(1, 0.04, 4, 14).rotateX(Math.PI / 2).translate(0, lift, 0),
						),
						new BoxGeometry(1.7, 0.12, 1.7).translate(0, 0.3, 0),
						...[-0.7, 0.7].map((left) => new BoxGeometry(0.16, 0.3, 1.7).translate(left, 0.1, 0)),
						new CylinderGeometry(0.06, 0.06, 2, 6).translate(1.12, 1, 0),
					),
					steel,
				],
			],
			spots(2),
		),
		sow(
			[
				[
					fuse(
						new CylinderGeometry(0.07, 0.14, 5, 6).translate(0, 2.5, 0),
						new BoxGeometry(1.5, 0.12, 0.12).translate(0, 3.6, 0),
						new BoxGeometry(1, 0.12, 0.12).translate(0, 4.3, 0),
					),
					steel,
				],
				[new SphereGeometry(0.28, 8, 6).translate(0, 5.1, 0), beacon],
			],
			spots(1),
		),
		sow([[new CylinderGeometry(0.04, 0.09, 3, 6).translate(0, 1.5, 0), steel]], spots(0)),
	];
};

/** 간판에 적는 업종과, 아파트 옆면의 동 번호. 한 장에 모아 그리고 조각으로 나눠 쓴다. */
const TRADES = [
	'치킨 호프',
	'24시 분식',
	'우리동네 약국',
	'코인 세탁소',
	'PC방',
	'심야 미용실',
	'만화 카페',
	'철물점',
] as const;
const BADGES = ['커피', '학원', '병원', '노래', '당구', '헬스', '치과', '국밥'] as const;
const TINTS = ['#ff2d78', '#1b1464', '#00a3c4', '#ffd23f', '#5a2fd0', '#ff7a3d', '#0f8f7a', '#f4ead6'] as const;
const SHEET = { wide: 1024, tall: 2176 } as const;

type Piece = readonly [number, number, number, number];

/** 그림 속 조각의 자리를 텍스처 좌표로 바꾼다. */
const piece = (left: number, top: number, wide: number, tall: number): Piece => [
	left / SHEET.wide,
	1 - (top + tall) / SHEET.tall,
	wide / SHEET.wide,
	tall / SHEET.tall,
];
const tradeAt = (index: number) => piece(4, (index % 8) * 160 + 4, 1016, 152);
const badgeAt = (index: number) => piece((index % 4) * 256 + 4, 1280 + Math.floor((index % 8) / 4) * 256 + 4, 248, 248);
const numberAt = (index: number) => piece((index % 4) * 256, 1792 + Math.floor((index % 12) / 4) * 128, 256, 128);

const signSheet = () =>
	paper(SHEET.wide, SHEET.tall, (context) => {
		const board = (
			text: string,
			tint: number,
			left: number,
			top: number,
			wide: number,
			tall: number,
			size: number,
		) => {
			const back = TINTS[tint % TINTS.length] ?? '#ff2d78';
			const bright = back === '#ffd23f' || back === '#f4ead6';

			context.fillStyle = back;
			context.fillRect(left, top, wide, tall);
			context.strokeStyle = bright ? '#1b1464' : '#f4ead6';
			context.lineWidth = 8;
			context.strokeRect(left + 10, top + 10, wide - 20, tall - 20);
			context.fillStyle = bright ? '#1b1464' : '#fff6dc';
			context.font = `700 ${size}px Cafe24Ssurround, sans-serif`;
			context.fillText(text, left + wide / 2, top + tall / 2 + size * 0.04, wide - 50);
		};

		context.textAlign = 'center';
		context.textBaseline = 'middle';
		TRADES.forEach((text, index) => board(text, index, 0, index * 160, 1024, 160, 108));
		BADGES.forEach((text, index) =>
			board(text, index + 3, (index % 4) * 256, 1280 + Math.floor(index / 4) * 256, 256, 256, 104),
		);
		context.font = '700 108px Cafe24Ssurround, sans-serif';
		context.fillStyle = '#1b1464';
		Array.from({ length: 12 }, (_, index) => index).forEach((index) =>
			context.fillText(
				String(101 + index),
				(index % 4) * 256 + 128,
				1792 + Math.floor(index / 4) * 128 + 68,
				240,
			),
		);
	});

/** 그림 조각을 여러 자리에 건다. */
const hang = (wide: number, tall: number, material: ShaderMaterial, plates: readonly (Spot & { piece: Piece })[]) => {
	const pane = new PlaneGeometry(wide, tall);

	pane.setAttribute(
		'aPiece',
		new InstancedBufferAttribute(new Float32Array(plates.flatMap((plate) => plate.piece)), 4),
	);

	return sow([[pane, material]], plates);
};

/** 큰길 쪽 벽을 바라보는 자리. `out`만큼 벽에서 떨어진다. */
const facingRoad = ({ left, wide, depth, order }: Pick<Block, 'left' | 'wide' | 'depth' | 'order'>, out = 0) => ({
	left: left - Math.sign(left) * (wide / 2 + out),
	depth,
	order,
	turn: (-Math.sign(left) * Math.PI) / 2,
});

/** 상가의 층마다 튀어나온 간판과 아파트 동 번호. */
const buildSigns = (blocks: readonly Block[], lights: ShaderMaterial, map: Texture) => {
	const badges = blocks
		.filter(({ near }) => near)
		.flatMap((block, index) =>
			Array.from({ length: Math.floor(block.tall / 2.5) - 1 }, (_, floor) => ({
				...facingRoad(block, 0.95),
				depth: block.depth + block.deep / 2 - 0.35 - (floor % 2) * 1.2,
				tall: 2.5 * (floor + 1) + 1.35,
				turn: 0,
				piece: badgeAt(index * 3 + floor * 5),
			})),
		);
	const flats = blocks.filter(({ kind }) => kind === 0);

	return {
		sown: [
			hang(1.5, 1.5, lights, badges),
			hang(
				4.4,
				2.2,
				ink('#ffffff', { map, kind: 'PIECES' }),
				flats.map((block, index) => ({
					...facingRoad(block, 0.05),
					tall: block.tall - 3.4,
					piece: numberAt(index),
				})),
			),
		],
		// 간판 뒤의 상자와 벽에 붙는 팔.
		backs: badges.flatMap(({ left, depth, tall, order }): Beam[] => [
			{ box: [left, tall, depth - 0.14, 1.66, 1.66, 0.24], tone: TONE.steel, seed: 0, order },
			{
				box: [left + Math.sign(left) * 0.9, tall, depth - 0.14, 0.5, 0.14, 0.14],
				tone: TONE.steel,
				seed: 0,
				order,
			},
		]),
	};
};

/** 보도. 길이 만나는 곳은 비운다. */
const PAVING: readonly Beam[] = Array.from({ length: 42 }, (_, index) => -11 - index * 3)
	.filter((depth) => JUNCTIONS.every((road) => Math.abs(depth - road) > 2.6))
	.flatMap((depth) =>
		[-1, 1].map((side) => ({
			box: [side * 9.65, CURB / 2, depth, 2.1, CURB, 3] as const,
			tone: TONE.walk,
			seed: 0,
			order: orderAt(depth),
		})),
	);

/** 길가 가게. 차양과 진열창, 문, 간판. 큰길을 바라본다. */
const buildShops = (blocks: readonly Block[], lamp: ShaderMaterial, lights: ShaderMaterial) => {
	const spots: Spot[] = [
		...blocks.filter(({ near }) => near).map((block) => facingRoad(block)),
		...TOWERS.map((tower, index) => facingRoad({ ...tower, order: index / TOWERS.length + 0.03 })),
	];
	const stripes = (odd: number) =>
		fuse(
			...[0, 1, 2, 3, 4, 5]
				.filter((index) => index % 2 === odd)
				.map((index) => new BoxGeometry(0.8, 0.1, 1.5).rotateX(0.42).translate(-2 + index * 0.8, 2.75, 0.75)),
		);
	const awning = fuse(stripes(0), new BoxGeometry(4.7, 0.75, 0.25).translate(0, 3.5, 0.15));
	const stripe = stripes(1);
	const window = fuse(
		new BoxGeometry(2.7, 1.6, 0.1).translate(-0.85, 1.35, 0.08),
		new BoxGeometry(0.9, 1.2, 0.1).translate(1.65, 1.6, 0.08),
	);
	const frame = fuse(
		...[-2.25, -1.3, -0.4, 0.55].map((left) => new BoxGeometry(0.1, 1.75, 0.16).translate(left, 1.35, 0.12)),
		new BoxGeometry(2.9, 0.14, 0.2).translate(-0.85, 0.5, 0.12),
		new BoxGeometry(0.1, 2.4, 0.16).translate(1.15, 1.2, 0.12),
		new BoxGeometry(0.1, 2.4, 0.16).translate(2.15, 1.2, 0.12),
		new BoxGeometry(0.95, 0.9, 0.12).translate(1.65, 0.5, 0.08),
	);
	const cream = ink('#f4ead6');
	const dark = ink('#1d1740');

	return [
		hang(
			4.6,
			0.69,
			lights,
			spots.map((spot, index) => ({
				...spot,
				left: spot.left - Math.sign(spot.left) * 0.3,
				tall: 3.5,
				piece: tradeAt(index * 3),
			})),
		),
		...[ink('#ff2d78'), ink('#00a3c4'), ink('#ff7a3d')].map((tint, index) =>
			sow(
				[
					[awning, tint],
					[stripe, cream],
					[window, lamp],
					[frame, dark],
				],
				spots.filter((_, place) => place % 3 === index),
			),
		),
	];
};

/** 고가 전철. 다섯 량이 큰길 위를 가로지른다. */
const buildTrain = (glass: ShaderMaterial) => {
	const root = new Group();
	const train = new Group();
	const steel = ink('#33258a');
	const body = ink('#f4ead6');
	const trim = ink('#ff2d78');

	root.position.set(0, STREET, RAIL);
	root.add(new Mesh(new BoxGeometry(320, 0.7, 2.4).translate(0, 10, 0), steel), train);

	// 난간과 침목 받침.
	root.add(
		new Mesh(
			fuse(
				...[-1, 1].flatMap((side) => [
					new BoxGeometry(320, 0.16, 0.12).translate(0, 11.1, side * 1.25),
					...Array.from({ length: 60 }, (_, index) =>
						new BoxGeometry(0.12, 0.9, 0.12).translate(-118 + index * 4, 10.7, side * 1.25),
					),
				]),
				...Array.from({ length: 12 }, (_, index) =>
					wedge(2.6, 1.4, 2.6, 0.45)
						.rotateX(Math.PI)
						.translate(-99 + index * 18, 9, 0),
				),
			),
			steel,
		),
	);

	for (let i = 0; i < 12; i += 1) {
		root.add(new Mesh(new BoxGeometry(0.9, 10, 1.2).translate(-99 + i * 18, 5, 0), steel));
	}

	for (let i = 0; i < 5; i += 1) {
		const coach = new Group();

		coach.position.set(i * 9.6, 11.8, 0);
		coach.add(
			new Mesh(
				fuse(
					slab(9.2, 2.5, 1.9, 0.38),
					slab(2.4, 0.4, 1.2, 0.1).translate(-2, 1.35, 0),
					slab(2.4, 0.4, 1.2, 0.1).translate(2, 1.35, 0),
				),
				body,
			),
			new Mesh(new BoxGeometry(9.24, 0.35, 1.94).translate(0, -0.75, 0), trim),
			...[-3.3, -1.1, 1.1, 3.3].map(
				(left) => new Mesh(new BoxGeometry(1.5, 0.9, 1.98).translate(left, 0.3, 0), glass),
			),
		);
		train.add(coach);
	}

	const pose = (time: number) => {
		root.visible = time >= toolHit(2);
		root.scale.y = Math.max(backOut(ramp(time, toolHit(2) + 0.15, 0.5)), 0.001);
		train.position.x = -170 + ((time * 24 + 225) % 300);
	};

	return { root, pose };
};

/** 이름을 달고 떠다니는 비행선. */
const buildBlimp = () => {
	const root = new Group();
	const cream = ink('#f4ead6');
	const pink = ink('#ff2d78');
	const words = lettering('없으면 만든다', 2.9, '#ffe14d');

	words.position.z = 4.4;
	root.add(
		new Mesh(new SphereGeometry(4.2, 40, 24).scale(3, 1, 1), cream),
		new Mesh(
			fuse(
				...[-7.5, -3.8, 0, 3.8, 7.5].map((left) =>
					new TorusGeometry(4.24 * Math.sqrt(1 - (left / 12.6) ** 2), 0.09, 6, 40)
						.rotateY(Math.PI / 2)
						.translate(left, 0, 0),
				),
				...[-1.4, 1.4].map((depth) =>
					new CylinderGeometry(0.5, 0.35, 1.8, 14).rotateZ(Math.PI / 2).translate(-2.2, -4.7, depth),
				),
			),
			ink('#33258a'),
		),
		new Mesh(new BoxGeometry(5, 1.4, 1.8).translate(0, -4.7, 0), pink),
		new Mesh(new BoxGeometry(3.4, 7.4, 0.4).translate(-11.4, 0, 0), pink),
		new Mesh(new BoxGeometry(3.4, 0.4, 7.4).translate(-11.4, 0, 0), pink),
		words,
	);

	const pose = (time: number) => {
		root.visible = time >= toolHit(3);
		words.visible = city.windows.value > 0.02;
		root.position.set(-110 + ((time * 3.4 + 60) % 230), 34 + Math.sin(time * 0.7) * 0.8, -185);
	};

	return { root, pose };
};

/** 도구 탑 모서리에 세로로 달린 간판. [탑 순번, 글자, 거리 위 높이, 색]. */
const BLADES = [
	[0, 'BUILD', 16, '#39e6ff'],
	[1, '커피', 14, '#ffe14d'],
	[1, 'OPEN', 25, '#ff2d8a'],
	[3, '야근', 15, '#39e6ff'],
	[3, 'MAKE', 27, '#ffe14d'],
	[4, '24시', 15, '#ff2d8a'],
	[5, 'RUN', 18, '#39e6ff'],
	[5, '심야식당', 31, '#ff2d8a'],
] as const;

const buildBlades = () => {
	const root = new Group();
	const dark = ink('#0f0838');
	const blades = BLADES.map(([tower, text, high, color]) => {
		const { left = 0, depth = 0, wide = 0 } = TOWERS[tower] ?? {};
		const side = Math.sign(left);
		const group = new Group();
		const tube = ink(color, { glow: 1 });
		const letters = Array.from(text);
		const tall = letters.length * 1.75 + 0.7;
		const words = lettering(letters.join('\n'), 1.75, color, '#0f0838');

		words.position.z = 0.4;
		group.add(
			new Mesh(new BoxGeometry(2.7, tall + 0.5, 0.3), tube),
			new Mesh(new BoxGeometry(2.2, tall, 0.5), dark),
			new Mesh(new BoxGeometry(1.6, 0.25, 0.2).translate(side * 2, tall / 3, 0), dark),
			words,
		);
		group.position.set(left - side * (wide / 2 + 2.6), STREET + high, depth - wide / 2 + 1.2);
		root.add(group);

		return { group, words, tube, at: toolHit(tower) + 0.35 };
	});

	const pose = (time: number) => {
		const lit = city.windows.value > 0.02;

		blades.forEach(({ group, words, tube, at }) => {
			group.visible = time >= at;
			group.scale.setScalar(Math.max(backOut(ramp(time, at, 0.3)), 0.001));
			words.visible = lit;
			dial(tube, 'uGlow', lit ? 1 : 0.05);
		});
	};

	return { root, pose };
};

export const buildCityProps = (blocks: readonly Block[]) => {
	const root = new Group();
	const lamp = ink('#ffe9a8', { glow: 1 });
	const glass = ink('#ffe14d', { glow: 1 });
	const beacon = ink('#ff3b5c', { glow: 1 });
	const map = signSheet();
	const lights = ink('#ffffff', { glow: 1, map, kind: 'PIECES' });
	const signs = buildSigns(blocks, lights, map);
	const sown = [
		...buildStreet(lamp),
		...buildRoofs(blocks, beacon),
		...buildShops(blocks, lamp, lights),
		...signs.sown,
	];
	const movers = [buildTrain(glass), buildBlimp(), buildBlades()];
	const dummy = new Object3D();
	// 외투와 팔, 머리, 머리카락과 다리와 가방. 발치가 y -0.75다.
	const people = [
		[
			fuse(
				turned([[0, 0.42], [0.17, 0.4], [0.25, 0.28], [0.24, -0.05], [0.29, -0.32], [0, -0.32]], 14).scale(1, 1, 0.72), // prettier-ignore
				new CylinderGeometry(0.07, 0.06, 0.52, 8).rotateX(-0.35).rotateZ(0.12).translate(-0.28, 0.08, 0.06),
				new CylinderGeometry(0.07, 0.06, 0.52, 8).rotateX(0.25).rotateZ(-0.12).translate(0.29, 0.08, -0.04),
			),
			'#ff7a3d',
		] as const,
		[new SphereGeometry(0.165, 12, 8).translate(0, 0.6, 0), '#f2b48c'] as const,
		[fuse(new BoxGeometry(0.15, 0.46, 0.17).translate(-0.1, -0.52, 0.09), new BoxGeometry(0.15, 0.46, 0.17).translate(0.1, -0.52, -0.09), slab(0.12, 0.34, 0.3, 0.04).translate(0.36, -0.28, 0), new SphereGeometry(0.185, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.45).translate(0, 0.63, -0.02)), '#1d1740'] as const, // prettier-ignore
	].map(([shape, color]) => new InstancedMesh(shape, ink(color), PEOPLE));
	const wings = new InstancedMesh(new BoxGeometry(1, 0.05, 0.36).translate(0.5, 0, 0), ink('#f4ead6'), BIRDS * 2);
	const stars = new InstancedMesh(new PlaneGeometry(1, 1), ink('#eaf2ff', { glow: 1 }), STARS);

	for (let i = 0; i < STARS; i += 1) {
		dummy.position.set((chance(i * 3) - 0.5) * 360, 14 + chance(i * 5) * 120, -310);
		dummy.rotation.z = Math.PI / 4;
		dummy.scale.setScalar(0.5 + chance(i * 7) ** 3 * 1.3);
		dummy.updateMatrix();
		stars.setMatrixAt(i, dummy.matrix);
	}

	[...people, wings, stars].forEach((mesh) => {
		mesh.frustumCulled = false;
	});
	const paving = raise([...PAVING, ...signs.backs], STREET);

	root.add(paving, ...sown.map((item) => item.root), ...movers.map((item) => item.root), ...people, wings, stars);

	/** 길가를 걷는 사람들. 걸음마다 조금씩 들썩인다. */
	const walk = (time: number, grown: number) => {
		dummy.rotation.set(0, 0, 0);

		for (let i = 0; i < PEOPLE; i += 1) {
			const way = chance(i * 5) > 0.5 ? 1 : -1;
			const gone = (time * (1.1 + chance(i) * 0.9) + chance(i * 3) * 118) % 118;
			const depth = way > 0 ? -12 - gone : -130 + gone;
			const tall = 0.85 + chance(i * 11) * 0.3;

			dummy.position.set(
				(i % 2 ? 1 : -1) * (8.75 + chance(i * 7) * 0.5),
				STREET + CURB + 0.75 * tall + Math.abs(Math.sin(time * 6 + i)) * 0.1,
				depth,
			);
			dummy.scale.setScalar(tall * Math.max(clamp01((grown - orderAt(depth) - 0.1) * 8), 0.0001));
			dummy.updateMatrix();
			people.forEach((mesh) => mesh.setMatrixAt(i, dummy.matrix));
		}

		people.forEach((mesh) => {
			mesh.instanceMatrix.needsUpdate = true;
		});
	};

	/** 날이 밝으면 새 떼가 큰길 위를 가로지른다. */
	const fly = (time: number) => {
		const since = time - FILM.askAt + 1;

		wings.visible = since > 0;

		for (let i = 0; i < BIRDS * 2; i += 1) {
			const bird = Math.floor(i / 2);
			const row = Math.ceil(bird / 2);

			dummy.position.set(
				-7 + since * 7 - row * 1.7,
				15 + (bird % 2 ? 1 : -1) * row * 0.55 + Math.sin(since * 2 + bird) * 0.3,
				-90,
			);
			dummy.rotation.set(0, i % 2 ? 0 : Math.PI, 0.3 + Math.sin(time * 9 + bird) * 0.45, 'YXZ');
			dummy.scale.setScalar(1.1);
			dummy.updateMatrix();
			wings.setMatrixAt(i, dummy.matrix);
		}

		dummy.rotation.order = 'XYZ';
		wings.instanceMatrix.needsUpdate = true;
	};

	const pose = (time: number, grown: number) => {
		const lit = city.windows.value > 0.02;

		[paving, ...people].forEach((mesh) => {
			mesh.visible = grown > 0;
		});
		sown.forEach((item) => item.pose(grown));
		movers.forEach((item) => item.pose(time));
		dial(lamp, 'uGlow', lit ? 1 : 0.05);
		dial(glass, 'uGlow', lit ? 1 : 0.05);
		dial(lights, 'uGlow', lit ? 1 : 0.05);
		dial(beacon, 'uGlow', lit && time % 2 < 1.1 ? 1 : 0.1);
		// 도시가 캄캄할 때만 별이 보인다.
		stars.visible = !lit && time < FILM.closeAt;
		walk(time, grown);
		fly(time);
	};

	return { root, pose };
};
