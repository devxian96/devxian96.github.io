import {
	BoxGeometry,
	CylinderGeometry,
	Group,
	InstancedBufferAttribute,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
	TextureLoader,
	TorusGeometry,
} from 'three';
import type { Texture } from 'three';
import { FILM } from '@/constants/film';
import { HOME_SCREENS } from '@/constants/home';
import { dial, ink } from '@/utils/film/ink';
import { backOut, chance, mix, pulse, ramp, smooth, TAU } from '@/utils/film/math';
import { screenAt, screenHit, STREET } from '@/utils/film/story';

/**
 * 서비스 화면 셋. 켜지는 방식이 저마다 다르다.
 * 에디봇은 조각이 날아와 맞춰지고, BUZZLE은 둥근 건물을 감싼 날개가 돌아 열리고, AI 홈페이지 빌더는 드론 떼가 하늘에 그린다.
 *
 * 셋 다 그림 한 장을 격자로 나눈 조각(mosaic)이고, 조각을 놓는 법만 다르다.
 */

/** 그림 한 장을 나눈 조각들. 조각마다 제 자리의 그림만 보여 준다. */
const mosaic = (columns: number, rows: number, map: Texture) => {
	const geometry = new PlaneGeometry(1, 1);
	const parts = new Float32Array(columns * rows * 4);

	for (let i = 0; i < columns * rows; i += 1) {
		parts.set([(i % columns) / columns, Math.floor(i / columns) / rows, 1 / columns, 1 / rows], i * 4);
	}

	geometry.setAttribute('aPiece', new InstancedBufferAttribute(parts, 4));

	const mesh = new InstancedMesh(geometry, ink('#ffffff', { glow: 1, map, kind: 'PIECES' }), columns * rows);

	mesh.frustumCulled = false;

	return mesh;
};

/** 조각이 날아와 맞춰지는 전광판. 큰길 위에 걸린다. */
const buildPuzzle = (map: Texture) => {
	const [columns, rows, wide, tall] = [6, 4, 16.4, 10.25];
	const root = new Group();
	const steel = ink('#241a5c');
	const pieces = mosaic(columns, rows, map);
	const dummy = new Object3D();
	const lift = -9;

	root.position.set(0, lift, -44);
	root.add(new Mesh(new BoxGeometry(17.4, 11.2, 0.8), steel), pieces);
	[-8, 8].forEach((left) => {
		const leg = new Mesh(new BoxGeometry(0.7, lift - STREET, 0.7), steel);

		leg.position.set(left, -(lift - STREET) / 2 - 5, -0.2);
		root.add(leg);
	});

	const pose = (time: number) => {
		root.visible = time >= FILM.screensAt - 1;

		for (let i = 0; i < columns * rows; i += 1) {
			const arrive = screenHit(0) - 0.1 + chance(i * 3) * 0.75;
			const way = (1 - ramp(time, arrive - 0.55, 0.55)) ** 2;
			const turn = chance(i * 7) * TAU;
			// 다 맞춰진 뒤에는 조각이 왼쪽부터 물결치며 들썩인다.
			const round = Math.max(Math.floor((time - screenHit(0) - 2) / 3), 0);
			const wave = screenHit(0) + 2 + round * 3 + (i % columns) * 0.16;

			dummy.position.set(
				((i % columns) + 0.5) * (wide / columns) - wide / 2 + Math.cos(turn) * 34 * way,
				(Math.floor(i / columns) + 0.5) * (tall / rows) - tall / 2 + Math.sin(turn) * 20 * way,
				0.5 + way * 12 + pulse(time, arrive, 0.22) * 0.9 + pulse(time, wave, 0.6) * 0.25,
			);
			dummy.rotation.set(way * 5 * (chance(i) - 0.5), way * 6 * (chance(i + 9) - 0.5), way * 4);
			dummy.scale.set(way < 1 ? wide / columns : 0.0001, tall / rows, 1);
			dummy.updateMatrix();
			pieces.setMatrixAt(i, dummy.matrix);
		}

		pieces.instanceMatrix.needsUpdate = true;
	};

	return { root, pose };
};

/** 둥근 건물을 감싼 곡면 전광판. 세로 날개가 차례로 돌아 그림을 연다. */
const buildWrap = (map: Texture) => {
	const [blades, radius, arc, aim] = [26, 8, 2.5, 1.1];
	const root = new Group();
	const wide = radius * arc;
	const pieces = mosaic(blades, 1, map);
	const dummy = new Object3D();
	const core = new Mesh(new CylinderGeometry(7.2, 7.2, 40, 48), ink('#33258a'));
	const band = ink('#ff2d78', { glow: 1 });

	root.position.set(-17, 0, -80.5);
	core.position.y = STREET + 20;
	root.add(core, pieces);
	[-21, -12, -7.6, 9.6, 15].forEach((lift) => {
		const ring = new Mesh(new TorusGeometry(7.35, 0.16, 8, 64).rotateX(Math.PI / 2), band);

		ring.position.y = lift;
		root.add(ring);
	});

	const pose = (time: number) => {
		root.visible = time >= FILM.screensAt - 1;

		for (let i = 0; i < blades; i += 1) {
			const open = backOut(ramp(time, screenHit(1) + i * 0.028, 0.4));
			const angle = aim + ((i + 0.5) / blades - 0.5) * arc;
			const swell = radius + Math.sin(time * 2.2 - i * 0.45) * 0.18 * open;

			dummy.position.set(Math.sin(angle) * swell, 1, Math.cos(angle) * swell);
			dummy.rotation.set(0, angle + (1 - open) * 1.5, 0);
			dummy.scale.set(time >= screenHit(1) ? (wide / blades) * 1.04 : 0.0001, wide / 1.6, 1);
			dummy.updateMatrix();
			pieces.setMatrixAt(i, dummy.matrix);
		}

		pieces.instanceMatrix.needsUpdate = true;
	};

	return { root, pose };
};

/** 드론 떼. 도시 곳곳에서 떠올라 밤하늘에 화면 한 장을 그린다. */
const buildDrones = (map: Texture) => {
	const [columns, rows, wide, tall] = [48, 30, 28, 17.5];
	const root = new Group();
	const pieces = mosaic(columns, rows, map);
	const dummy = new Object3D();

	root.position.set(0, 13, -138);
	root.add(pieces);

	const pose = (time: number) => {
		root.visible = time >= screenAt(2) && time < FILM.closeAt;

		if (!root.visible) {
			return;
		}

		// 나는 동안은 불빛 점이고, 다 모인 순간 그림이 된다.
		const shown = smooth(ramp(time, screenHit(2), 0.3));
		const size = mix(0.5, 1.01, shown);

		dial(pieces.material, 'uBlank', 1 - shown);

		for (let i = 0; i < columns * rows; i += 1) {
			const column = i % columns;
			const row = Math.floor(i / columns);
			const way = 1 - smooth(ramp(time, screenAt(2) + chance(i * 5) * 0.45, 0.8));
			const swirl = way * 5 + chance(i) * TAU;

			dummy.position.set(
				((column + 0.5) / columns - 0.5) * wide + way * ((chance(i * 3) - 0.5) * 90 + Math.cos(swirl) * 9),
				((row + 0.5) / rows - 0.5) * tall + way * (-34 + chance(i * 11) * 26 + Math.sin(swirl) * 5),
				Math.sin(time * 1.8 + column * 0.22 + row * 0.16) * 0.3 + way * (chance(i * 13) * 60 - 25),
			);
			dummy.scale.set((wide / columns) * size, (tall / rows) * size, 1);
			dummy.updateMatrix();
			pieces.setMatrixAt(i, dummy.matrix);
		}

		pieces.instanceMatrix.needsUpdate = true;
	};

	return { root, pose };
};

/** `onLoad`는 화면 그림이 늦게 도착했을 때 불린다. */
export const buildBoards = (onLoad: () => void) => {
	const root = new Group();
	const loader = new TextureLoader();
	const boards = [buildPuzzle, buildWrap, buildDrones].map((build, index) => {
		const map = loader.load(HOME_SCREENS[index]?.project.image ?? '', onLoad);

		map.anisotropy = 8;

		return build(map);
	});

	root.add(...boards.map((board) => board.root));

	return { root, pose: (time: number) => boards.forEach((board) => board.pose(time)) };
};
