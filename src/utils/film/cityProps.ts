import {
	BoxGeometry,
	CapsuleGeometry,
	ConeGeometry,
	CylinderGeometry,
	Group,
	IcosahedronGeometry,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
	SphereGeometry,
} from 'three';
import type { BufferGeometry, ShaderMaterial } from 'three';
import { FILM } from '@/constants/film';
import { city, dial, ink } from '@/utils/film/ink';
import { backOut, chance, clamp01, ramp } from '@/utils/film/math';
import { lettering } from '@/utils/film/sheets';
import { LOT, STREET, toolHit, TOWERS } from '@/utils/film/story';

/**
 * 도시의 소품. 가로등, 나무, 사람, 옥상, 고가 전철, 비행선, 별, 새.
 * 빈 땅에서 시작하는 이야기라 처음에는 아무것도 없고, 전부 건물과 같은 차례로 솟는다.
 */

/** 큰길과 만나는 길들. 전철은 그중 하나 위로 지난다. */
const JUNCTIONS = [-28, -56, -72, -105] as const;
const RAIL = -56;
const PEOPLE = 46;
const BIRDS = 15;
const STARS = 150;

const orderAt = (depth: number) => clamp01((-depth - 22) / 190) * 0.62;

const PLAIN = [[1, 1]] as const;
const STEPPED = [[1, 0.7], [0.7, 1]] as const; // prettier-ignore
const SPIRED = [[1, 0.55], [0.72, 0.84], [0.4, 1.14]] as const; // prettier-ignore

/** 이름 없는 건물 하나의 자리와 크기, 솟는 차례. */
export const crowdAt = (index: number) => {
	const depth = -22 - chance(index * 3) * 190;
	const side = index % 2 ? 1 : -1;
	// 큰길과 끝의 빈 땅은 비워 둔다. 길가에는 낮은 집만 서고, 전철이 지나는 자리는 피한다.
	const near = index % 5 === 0 && depth > LOT + 26 && Math.abs(depth - RAIL) > 6;

	return {
		left: side * (near ? 14 + chance(index * 7) * 4 : 27 + chance(index * 7) ** 1.4 * 105),
		depth,
		wide: near ? 5 + chance(index * 13) * 2 : 6 + chance(index * 13) * 8,
		tall: near ? 4 + chance(index * 11) * 6 : 9 + chance(index * 11) ** 1.8 * 52,
		deep: 6 + chance(index * 17) * 7,
		order: orderAt(depth) + chance(index * 19) * 0.22,
		// 위로 갈수록 좁아지는 층. [너비 비율, 높이 비율]. 전부 땅에서 시작해 함께 솟는다.
		tiers: near || chance(index * 31) < 0.3 ? PLAIN : chance(index * 31) < 0.7 ? STEPPED : SPIRED,
	};
};

interface Spot {
	left: number;
	depth: number;
	order: number;
	/** 밑에 깔린 건물의 높이. 건물이 솟는 만큼 함께 올라간다. */
	tall?: number;
	turn?: number;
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
		spots.forEach(({ left, depth, order, tall = 0, turn = 0 }, index) => {
			const rise = clamp01((grown - order) * 8);

			dummy.position.set(left, STREET + tall * rise, depth);
			dummy.rotation.y = turn;
			dummy.scale.setScalar(Math.max(rise, 0.0001));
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

			return { left, depth, order: orderAt(depth), turn };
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
				[new BoxGeometry(0.14, 5.4, 0.14).translate(0, 2.7, 0), steel],
				[new BoxGeometry(1.5, 0.12, 0.14).translate(-0.7, 5.4, 0), steel],
				[new BoxGeometry(0.75, 0.16, 0.34).translate(-1.2, 5.28, 0), lamp],
			],
			[...along(13, -14, 9, 8.95), ...along(13, -18.5, 9, -8.95, Math.PI)],
		),
		sow(
			[
				[new CylinderGeometry(0.09, 0.13, 1.5, 8).translate(0, 0.75, 0), steel],
				[new IcosahedronGeometry(0.95, 1).scale(0.85, 1.2, 0.85).translate(0, 2.3, 0), ink('#1fa38c')],
			],
			[...along(13, -18.5, 9, 9.05), ...along(13, -14, 9, -9.05)],
		),
	];
};

/** 이름 없는 건물들의 옥상. 물탱크 아니면 안테나가 선다. */
const buildRoofs = (crowd: number, beacon: ShaderMaterial) => {
	const steel = ink('#241a5c');
	const spots = Array.from({ length: crowd }, (_, index) => {
		const { left, depth, tall, wide, order, tiers } = crowdAt(index);
		const aside = tiers.length > 1 ? 0 : (chance(index * 29) - 0.5) * wide * 0.4;
		const top = tall * (tiers[tiers.length - 1]?.[1] ?? 1);

		return { left: left + aside, depth, order, tall: top, turn: chance(index) * 3 };
	});

	return [
		sow(
			[
				[new CylinderGeometry(1, 1, 1.9, 18).translate(0, 1.9, 0), ink('#b0567a')],
				[new ConeGeometry(1.2, 0.9, 18).translate(0, 3.3, 0), steel],
				[new BoxGeometry(1.3, 1, 1.3).translate(0, 0.5, 0), steel],
			],
			spots.filter((_, index) => index % 3 === 0),
		),
		sow(
			[
				[new BoxGeometry(0.16, 5, 0.16).translate(0, 2.5, 0), steel],
				[new BoxGeometry(1.5, 0.12, 0.12).translate(0, 3.6, 0), steel],
				[new BoxGeometry(1, 0.12, 0.12).translate(0, 4.3, 0), steel],
				[new SphereGeometry(0.28, 10, 8).translate(0, 5.1, 0), beacon],
			],
			spots.filter((_, index) => index % 3 === 1),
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

	for (let i = 0; i < 12; i += 1) {
		root.add(new Mesh(new BoxGeometry(0.9, 10, 1.2).translate(-99 + i * 18, 5, 0), steel));
	}

	for (let i = 0; i < 5; i += 1) {
		const coach = new Group();

		coach.position.set(i * 9.6, 11.8, 0);
		coach.add(
			new Mesh(new BoxGeometry(9.2, 2.5, 1.9), body),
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
			new Mesh(new BoxGeometry(1.2, 0.25, 0.2).translate(side * 1.7, tall / 3, 0), dark),
			words,
		);
		group.position.set(left - side * (wide / 2 + 1.7), STREET + high, depth - wide / 2 + 1.2);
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

export const buildCityProps = (crowd: number) => {
	const root = new Group();
	const lamp = ink('#ffe9a8', { glow: 1 });
	const glass = ink('#ffe14d', { glow: 1 });
	const beacon = ink('#ff3b5c', { glow: 1 });
	const sown = [...buildStreet(lamp), ...buildRoofs(crowd, beacon)];
	const movers = [buildTrain(glass), buildBlimp(), buildBlades()];
	const dummy = new Object3D();
	const people = new InstancedMesh(new CapsuleGeometry(0.26, 0.95, 4, 12), ink('#ff7a3d'), PEOPLE);
	const wings = new InstancedMesh(new BoxGeometry(1, 0.05, 0.36).translate(0.5, 0, 0), ink('#f4ead6'), BIRDS * 2);
	const stars = new InstancedMesh(new PlaneGeometry(1, 1), ink('#eaf2ff', { glow: 1 }), STARS);

	for (let i = 0; i < STARS; i += 1) {
		dummy.position.set((chance(i * 3) - 0.5) * 360, 14 + chance(i * 5) * 120, -310);
		dummy.rotation.z = Math.PI / 4;
		dummy.scale.setScalar(0.5 + chance(i * 7) ** 3 * 1.3);
		dummy.updateMatrix();
		stars.setMatrixAt(i, dummy.matrix);
	}

	[people, wings, stars].forEach((mesh) => {
		mesh.frustumCulled = false;
	});
	root.add(...sown.map((item) => item.root), ...movers.map((item) => item.root), people, wings, stars);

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
				STREET + 0.75 * tall + Math.abs(Math.sin(time * 6 + i)) * 0.1,
				depth,
			);
			dummy.scale.setScalar(tall * Math.max(clamp01((grown - orderAt(depth) - 0.1) * 8), 0.0001));
			dummy.updateMatrix();
			people.setMatrixAt(i, dummy.matrix);
		}

		people.instanceMatrix.needsUpdate = true;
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

		sown.forEach((item) => item.pose(grown));
		movers.forEach((item) => item.pose(time));
		dial(lamp, 'uGlow', lit ? 1 : 0.05);
		dial(glass, 'uGlow', lit ? 1 : 0.05);
		dial(beacon, 'uGlow', lit && time % 2 < 1.1 ? 1 : 0.1);
		// 도시가 캄캄할 때만 별이 보인다.
		stars.visible = !lit && time < FILM.closeAt;
		walk(time, grown);
		fly(time);
	};

	return { root, pose };
};
