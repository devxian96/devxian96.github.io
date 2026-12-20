import {
	BoxGeometry,
	CircleGeometry,
	Float32BufferAttribute,
	Group,
	InstancedBufferAttribute,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
} from 'three';
import { WORKS } from '@/constants/works';
import { buildBoards } from '@/utils/film/boards';
import { buildCityProps, crowdAt } from '@/utils/film/cityProps';
import { buildExtras } from '@/utils/film/extras';
import { city, ink } from '@/utils/film/ink';
import { backOut, chance, clamp01, mix, ramp } from '@/utils/film/math';
import { facing, lettering } from '@/utils/film/sheets';
import { growAt, STREET, toolHit, TOWERS, windowsAt } from '@/utils/film/story';

/** 창밖의 도시. 처음에는 빈 땅이고, 엔터 소리마다 한 구역씩 솟는다. */

const CROWD = 250;
const CARS = 26;
/** 솟는 소리. [글자, 크기, 거리 위 높이]. */
const NOISES = [
	['쿵', 6.5, 8],
	['콰광', 6, 22],
	['쿠웅', 6, 7],
	['쾅', 6.5, 8],
	['쿠쿵', 5, 9],
	['콰아앙', 13, 22],
] as const;

/** 건물 상자 하나. `aTower`는 [창 무늬 씨앗, 솟는 차례]다. 늘 서 있어야 하는 것은 차례를 음수로 둔다. */
const towerBox = (seed: number) => {
	const geometry = new BoxGeometry(1, 1, 1);

	geometry.setAttribute('aTower', new Float32BufferAttribute(Array.from({ length: 24 }, () => [seed, -9]).flat(), 2));

	return geometry;
};

/** 이름이 길면 하이픈에서 줄을 바꾼다. */
const wrap = (name: string) => (name.length > 12 ? name.replaceAll('-', '-\n') : name);

const buildCrowd = () => {
	const geometry = new BoxGeometry(1, 1, 1);
	const blocks = Array.from({ length: CROWD }, (_, index) => {
		const { tiers, ...block } = crowdAt(index);

		return tiers.map(([spread, high]) => ({ ...block, spread, tall: block.tall * high, seed: chance(index) }));
	}).flat();
	const mesh = new InstancedMesh(geometry, ink('#4a3bb0', { kind: 'TOWER' }), blocks.length);
	const dummy = new Object3D();

	blocks.forEach(({ left, depth, wide, deep, tall, spread }, index) => {
		dummy.position.set(left, STREET + tall / 2, depth);
		dummy.scale.set(wide * spread, tall, deep * spread);
		dummy.updateMatrix();
		mesh.setMatrixAt(index, dummy.matrix);
	});
	geometry.setAttribute(
		'aTower',
		new InstancedBufferAttribute(new Float32Array(blocks.flatMap(({ seed, order }) => [seed, order])), 2),
	);
	mesh.frustumCulled = false;

	return mesh;
};

export const buildCity = (onLoad: () => void) => {
	const root = new Group();
	const skin = ink('#2f6df0', { kind: 'TOWER' });
	const steel = ink('#241a5c');
	const road = ink('#ff2d78', { glow: 1 });
	const ground = new Mesh(new PlaneGeometry(700, 500).rotateX(-Math.PI / 2), ink('#2a1c70'));
	const moon = new Mesh(new CircleGeometry(26, 48), ink('#fff0c8', { glow: 1 }));
	const dummy = new Object3D();

	ground.position.set(0, STREET, -180);
	moon.position.set(58, 52, -300);
	root.add(ground, moon, buildCrowd());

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

	const cars = new InstancedMesh(new BoxGeometry(0.9, 0.5, 2.6), ink('#ffe08a', { glow: 1 }), CARS);

	cars.frustumCulled = false;
	root.add(cars);

	// 청년이 사는 건물의 바깥벽. 카메라가 창밖으로 빠져나갔을 때 보인다. [x, y, 너비, 높이].
	[
		[-21.7, 0, 40, 60],
		[21.7, 0, 40, 60],
		[0, 16.3, 3.4, 27.4],
		[0, -14.75, 3.4, 30.5],
	].forEach(([left = 0, lift = 0, wide = 1, tall = 1]) => {
		const slab = new Mesh(towerBox(0.19), ink('#4a3bb0', { kind: 'TOWER' }));

		slab.position.set(left, lift, -1.9);
		slab.scale.set(wide, tall, 0.2);
		root.add(slab);
	});

	const towers = TOWERS.map(({ left, depth, tall, wide }, index) => {
		const group = new Group();
		const body = new Mesh(towerBox(index * 0.17 + 0.05), skin);
		const tint = index % 2 ? '#ffe14d' : '#ffffff';
		const sign = lettering(wrap(WORKS[index]?.name ?? ''), 3.4, tint, '#0b0820', wide + 5);
		const [sound, size, high] = NOISES[index] ?? NOISES[0];
		const noise = lettering(sound, size, '#ff2d78', '#fff6dc');

		body.scale.set(wide, tall, wide);
		body.position.y = tall / 2;
		sign.position.set(left > 0 ? -1.5 : 1.5, tall - 4, wide / 2 + 0.6);
		group.position.set(left, STREET, depth);
		group.add(body, sign);

		// 옥상과 허리의 덧붙은 덩어리. 상자 하나로 보이지 않게 한다. [너비 비율, 높이, 놓이는 높이].
		[
			[0.62, 5, tall + 2.5],
			[0.12, 11, tall + 9],
			[1.16, 1.2, tall * 0.5],
		].forEach(([spread = 1, high = 1, lift = 0]) => {
			const part = new Mesh(new BoxGeometry(wide * spread, high, wide * spread), steel);

			part.position.y = lift;
			group.add(part);
		});
		noise.position.set(left * 0.4, STREET + high, depth + wide / 2 + 3);
		facing(noise, index % 2 ? -0.16 : 0.14);
		root.add(group, noise);

		return { group, sign, noise, at: toolHit(index) };
	});

	const boards = buildBoards(onLoad);
	const extras = buildExtras();
	const props = buildCityProps(CROWD);

	root.add(boards.root, extras.root, props.root);

	const pose = (time: number) => {
		const grown = growAt(time);

		city.grow.value = grown;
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

			dummy.position.set(way * (2.6 + (i % 3) * 1.6), STREET + 0.4, way > 0 ? -6 - gone : -138 + gone);
			dummy.scale.setScalar(grown * CARS > i ? 1 : 0.0001);
			dummy.updateMatrix();
			cars.setMatrixAt(i, dummy.matrix);
		}

		cars.instanceMatrix.needsUpdate = true;
	};

	return { root, pose };
};
