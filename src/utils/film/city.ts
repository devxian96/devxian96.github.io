import {
	BoxGeometry,
	CircleGeometry,
	CylinderGeometry,
	ExtrudeGeometry,
	Group,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
	Shape,
} from 'three';
import { WORKS } from '@/constants/works';
import { buildBlocks, dress, planBlocks, raise, TONE, towerBox } from '@/utils/film/blocks';
import type { Kind } from '@/utils/film/blocks';
import { buildBoards } from '@/utils/film/boards';
import { buildCityProps } from '@/utils/film/cityProps';
import { buildExtras } from '@/utils/film/extras';
import { city, ink } from '@/utils/film/ink';
import { backOut, chance, clamp01, mix, ramp } from '@/utils/film/math';
import { fuse, slab } from '@/utils/film/shapes';
import { facing, lettering } from '@/utils/film/sheets';
import { growAt, STREET, toolHit, TOWERS, windowsAt } from '@/utils/film/story';

/** 창밖의 도시. 처음에는 빈 땅이고, 엔터 소리마다 한 구역씩 솟는다. */

const CARS = 26;
/** 솟는 소리. [글자, 크기, 거리 위 높이, 큰길에서 벗어난 몫, 건물보다 앞으로 나온 거리]. */
const NOISES = [
	['쿵', 6.5, 8, 0.4, 3],
	['콰광', 6, 22, 0.4, 3],
	['쿠웅', 6, 7, 0.4, 3],
	['쾅', 6.5, 8, 0.4, 3],
	['쿠쿵', 5, 9, 0.4, 3],
	// 멀리서 잡는 컷이라 길 양쪽 건물에 가리지 않게 큰길 가운데로 당긴다.
	['콰아앙', 5.5, 21, 0, 50],
] as const;

/** 도구 탑의 종류. 아파트, 사무 빌딩, 상가를 섞는다. */
const KINDS: readonly Kind[] = [3, 1, 2, 3, 1, 3];

/** 도구 탑에만 붙는 것. 층층이 가늘어지는 안테나와 정문. 높이는 탑 발치가 0이다. */
const crownTower = (wide: number, tall: number) =>
	fuse(
		new CylinderGeometry(0.22, 0.42, 6, 8).translate(0, tall + 5.7, 0),
		new CylinderGeometry(0.07, 0.16, 6, 8).translate(0, tall + 11.5, 0),
		...[7, 8.4, 9.6].map((lift, index) =>
			new BoxGeometry(2.4 - index * 0.6, 0.14, 0.14).translate(0, tall + lift, 0),
		),
		// 정문 차양과 기둥, 문틀.
		slab(4.6, 0.35, 2.2, 0.1).translate(0, 3.5, wide / 2 + 1),
		...[-1.9, 1.9].map((left) => new CylinderGeometry(0.13, 0.13, 3.4, 10).translate(left, 1.7, wide / 2 + 1.8)),
		...[-1.5, 0, 1.5].map((left) => new BoxGeometry(0.16, 3.2, 0.2).translate(left, 1.6, wide / 2 + 0.1)),
	);

/** 옆모습 [앞뒤, 높이]를 너비만큼 밀어 깎는다. 앞이 +z다. */
const pressed = (side: Shape, wide: number, bevel: number) =>
	new ExtrudeGeometry(side, { depth: wide - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 }) // prettier-ignore
		.translate(0, 0, bevel - wide / 2)
		.rotateY(-Math.PI / 2);

/** 자동차. 앞이 +z다. [차체, 유리, 바퀴, 앞등과 길에 깔린 빛, 뒷등]. */
const carParts = () => {
	const side = new Shape();
	const cabin = new Shape();

	// 보닛에서 트렁크까지. 바퀴 자리는 둥글게 파낸다.
	side.moveTo(1.5, 0.24);
	side.lineTo(1.52, 0.52);
	side.quadraticCurveTo(1.46, 0.66, 0.78, 0.72);
	side.lineTo(-1.12, 0.74);
	side.quadraticCurveTo(-1.5, 0.72, -1.52, 0.5);
	side.lineTo(-1.5, 0.24);
	side.lineTo(-1.3, 0.24);
	side.absarc(-0.95, 0.26, 0.35, Math.PI, 0, true);
	side.lineTo(0.6, 0.24);
	side.absarc(0.95, 0.26, 0.35, Math.PI, 0, true);
	cabin.moveTo(0.74, 0.68);
	cabin.lineTo(0.2, 1.12);
	cabin.lineTo(-0.72, 1.12);
	cabin.lineTo(-1.14, 0.68);

	return {
		paint: fuse(
			pressed(side, 1.36, 0.05),
			slab(1.08, 0.08, 1.06, 0.03).translate(0, 1.15, -0.26),
			// 앞뒤 문 사이 기둥과 사이드미러.
			new BoxGeometry(1.2, 0.44, 0.09).translate(0, 0.92, -0.26),
			...[-1, 1].map((aside) => slab(0.16, 0.12, 0.09, 0.03).translate(aside * 0.7, 0.8, 0.52)),
		),
		glass: pressed(cabin, 1.16, 0.02),
		tyres: fuse(
			...[-1, 1].flatMap((aside) =>
				[-0.95, 0.95].map((depth) =>
					new CylinderGeometry(0.29, 0.29, 0.22, 16)
						.rotateZ(Math.PI / 2)
						.translate(aside * 0.58, 0.29, depth),
				),
			),
			slab(1.38, 0.12, 3.12, 0.04).translate(0, 0.25, 0),
		),
		front: fuse(
			...[-0.45, 0.45].map((left) => slab(0.3, 0.15, 0.1, 0.03).translate(left, 0.53, 1.53)),
			new BoxGeometry(1.1, 0.02, 2.6).translate(0, 0.03, 3.1),
		),
		rear: fuse(...[-0.45, 0.45].map((left) => slab(0.3, 0.13, 0.1, 0.03).translate(left, 0.56, -1.54))),
	};
};

/** 이름이 길면 하이픈에서 줄을 바꾼다. */
const wrap = (name: string) => (name.length > 12 ? name.replaceAll('-', '-\n') : name);

export const buildCity = (onLoad: () => void) => {
	const root = new Group();
	const blocks = planBlocks();
	const crowd = buildBlocks(blocks);
	const skin = ink('#2f6df0', { kind: 'TOWER' });
	const steel = ink('#241a5c');
	const road = ink('#ff2d78', { glow: 1 });
	const ground = new Mesh(new PlaneGeometry(700, 500).rotateX(-Math.PI / 2), ink('#2a1c70'));
	const moon = new Mesh(new CircleGeometry(26, 48), ink('#fff0c8', { glow: 1 }));
	const dummy = new Object3D();

	ground.position.set(0, STREET, -180);
	moon.position.set(58, 52, -300);
	root.add(ground, moon, ...crowd);

	// 큰길 양옆과 가로지르는 길의 불빛. [x, z, 너비, 깊이].
	[
		[-8.4, -70, 0.35, 150],
		[8.4, -70, 0.35, 150],
		[0, -28, 220, 0.35],
		[0, -56, 220, 0.35],
		[0, -72, 220, 0.35],
		[0, -105, 220, 0.35],
	].forEach(([left = 0, depth = 0, wide = 1, deep = 1]) => {
		const line = new Mesh(new BoxGeometry(wide, 0.1, deep), road);

		line.position.set(left, STREET + 0.06, depth);
		root.add(line);
	});

	const parts = carParts();
	const paints = ['#ffd23f', '#ff5a3c', '#f4ead6'].map((color) => new InstancedMesh(parts.paint, ink(color), CARS));
	const fittings = [
		new InstancedMesh(parts.glass, ink('#1d1740'), CARS),
		new InstancedMesh(parts.tyres, ink('#0f0838'), CARS),
		new InstancedMesh(parts.front, ink('#ffe08a', { glow: 1 }), CARS),
		new InstancedMesh(parts.rear, ink('#ff2d50', { glow: 1 }), CARS),
	];

	[...paints, ...fittings].forEach((mesh) => {
		mesh.frustumCulled = false;
	});
	root.add(...paints, ...fittings);

	// 청년이 사는 건물의 바깥벽. 카메라가 창밖으로 빠져나갔을 때 보인다. [x, y, 너비, 높이].
	[
		[-21.7, 0, 40, 60],
		[21.7, 0, 40, 60],
		[0, 16.3, 3.4, 27.4],
		[0, -14.75, 3.4, 30.5],
	].forEach(([left = 0, lift = 0, wide = 1, tall = 1]) => {
		const home = new Mesh(towerBox(0.19, 3, [wide, tall, 0.2]), ink('#4a3bb0', { kind: 'TOWER' }));

		home.position.set(left, lift, -1.9);
		home.scale.set(wide, tall, 0.2);
		root.add(home);
	});

	const towers = TOWERS.map(({ left, depth, tall, wide }, index) => {
		const group = new Group();
		const kind = KINDS[index] ?? 3;
		const seed = index * 0.17 + 0.05;
		const body = new Mesh(towerBox(seed, kind + 0.5, [wide, tall, wide]), skin);
		const tint = index % 2 ? '#ffe14d' : '#ffffff';
		const sign = lettering(wrap(WORKS[index]?.name ?? ''), 3.4, tint, '#0b0820', wide + 5);
		const [sound, size, high, side, near] = NOISES[index] ?? NOISES[0];
		const noise = lettering(sound, size, '#ff2d78', '#fff6dc');

		body.scale.set(wide, tall, wide);
		body.position.y = tall / 2;
		sign.position.set(left > 0 ? -1.5 : 1.5, tall - 4, wide / 2 + 1.75);
		group.position.set(left, STREET, depth);
		group.add(body, sign);

		// 이름 간판은 발코니보다 앞에 세운 틀에 건다.
		const mount = [-5.2, -2.6].flatMap((lift) => [
			{ box: [0, tall + lift, wide / 2 + 1.5, wide + 1, 0.2, 0.14] as const, tone: TONE.steel, seed, order: -9 },
			...[-0.4, 0.4].map((side) => ({
				box: [side * wide, tall + lift, wide / 2 + 0.75, 0.16, 0.16, 1.5] as const,
				tone: TONE.steel,
				seed,
				order: -9,
			})),
		]);

		group.add(
			new Mesh(crownTower(wide, tall), steel),
			raise(
				[
					...dress(
						{ left: 0, depth: 0, wide, deep: wide, tall, seed, order: -9, kind },
						left > 0 ? -1 : 1,
						2,
						true,
					),
					...mount,
				],
				0,
			),
		);
		noise.position.set(left * side, STREET + high, depth + wide / 2 + near);
		facing(noise, index % 2 ? -0.16 : 0.14);
		root.add(group, noise);

		return { group, sign, noise, at: toolHit(index) };
	});

	const boards = buildBoards(onLoad);
	const extras = buildExtras();
	const props = buildCityProps(blocks);

	root.add(boards.root, extras.root, props.root);

	const pose = (time: number) => {
		const grown = growAt(time);

		city.grow.value = grown;
		// 솟기 전에는 접힌 채로도 그리지 않는다.
		[...crowd, ...paints, ...fittings].forEach((mesh) => {
			mesh.visible = grown > 0;
		});
		city.windows.value = windowsAt(time);
		towers.forEach(({ group, sign, noise, at }) => {
			const rise = backOut(ramp(time, at, 0.42));
			const spread = mix(1.25, 1, clamp01(rise));

			group.visible = time >= at;
			// 정전이면 간판도 꺼진다.
			sign.visible = city.windows.value > 0.02;
			group.scale.set(spread, Math.max(rise, 0.001), spread);
			noise.visible = time >= at && time < at + 0.95;
			noise.scale.setScalar(0.6 + 0.6 * ramp(time, at, 0.1) - 0.2 * ramp(time, at + 0.1, 0.16));
		});
		boards.pose(time);
		extras.pose(time);
		props.pose(time, grown);

		for (let i = 0; i < CARS; i += 1) {
			const way = i % 2 ? 1 : -1;
			const gone = (time * (9 + chance(i) * 8) + i * 41) % 132;

			dummy.position.set(way * (2.6 + (i % 3) * 1.6), STREET, way > 0 ? -6 - gone : -138 + gone);
			dummy.rotation.y = way > 0 ? Math.PI : 0;
			dummy.scale.setScalar(grown * CARS > i ? 1 : 0.0001);
			dummy.updateMatrix();
			fittings.forEach((mesh) => mesh.setMatrixAt(i, dummy.matrix));
			// 차마다 칠 하나만 입는다.
			paints.forEach((mesh, index) => {
				dummy.scale.setScalar(grown * CARS > i && i % paints.length === index ? 1 : 0.0001);
				dummy.updateMatrix();
				mesh.setMatrixAt(i, dummy.matrix);
			});
		}

		[...paints, ...fittings].forEach((mesh) => {
			mesh.instanceMatrix.needsUpdate = true;
		});
	};

	return { root, pose };
};
