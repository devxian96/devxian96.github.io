import {
	BoxGeometry,
	CatmullRomCurve3,
	ConeGeometry,
	CylinderGeometry,
	Group,
	IcosahedronGeometry,
	InstancedMesh,
	Mesh,
	Object3D,
	SphereGeometry,
	TorusGeometry,
	TubeGeometry,
	Vector3,
} from 'three';
import { FILM } from '@/constants/film';
import { dial, ink } from '@/utils/film/ink';
import { chance, TAU } from '@/utils/film/math';
import { memo, poster, whiteboard } from '@/utils/film/prints';
import { bake, capsule, egg, melt } from '@/utils/film/sculpt';
import { lettering } from '@/utils/film/sheets';

/** 방의 소품. 카메라가 청년을 정면에서 볼 때 뒤로 비치는 벽과, 손 둘레의 책상을 채운다. 단위는 미터다. */

const DESK = 0.745;
const BULBS = 26;

/** 디버깅 오리. 막힐 때 말을 거는 상대라 모니터 밑에 앉아 있다. */
const buildDuck = () => {
	const root = new Group();
	const black = ink('#0b0820');
	const body = egg([0, 0.028, 0], [0.034, 0.027, 0.043]);
	const crown = egg([0, 0.068, 0.02], [0.023, 0.023, 0.023]);
	const rump = capsule([0, 0.036, -0.03], [0, 0.054, -0.05], 0.013, 0.006);
	const beak = new Mesh(new ConeGeometry(0.011, 0.022, 12).rotateX(Math.PI / 2), ink('#ff7a3d'));

	beak.position.set(0, 0.065, 0.05);
	beak.scale.y = 0.6;
	root.add(
		new Mesh(
			bake(
				(left, lift, depth) =>
					melt(
						melt(body(left, lift, depth), crown(left, lift, depth), 0.014),
						rump(left, lift, depth),
						0.012,
					),
				[-0.045, -0.005, -0.065],
				[0.045, 0.1, 0.055],
				0.004,
			),
			ink('#ffd23f', { glow: 0.3 }),
		),
		beak,
	);
	[-1, 1].forEach((side) => {
		const ball = new Mesh(new SphereGeometry(0.0036, 10, 8), black);

		ball.position.set(side * 0.013, 0.075, 0.0385);
		root.add(ball);
	});

	return root;
};

/** 잎이 넓은 화분. */
const buildPlant = () => {
	const root = new Group();
	const green = ink('#1fa38c');
	const pot = new Mesh(new CylinderGeometry(0.17, 0.13, 0.3, 28), ink('#f4ead6'));

	pot.position.y = 0.15;
	root.add(pot);

	for (let i = 0; i < 11; i += 1) {
		const turn = chance(i * 3) * TAU;
		const high = 0.55 + chance(i * 5) * 0.75;
		const reach = 0.16 + chance(i * 7) * 0.22;
		const tip = new Vector3(Math.cos(turn) * reach, high, Math.sin(turn) * reach);
		const stem = new CatmullRomCurve3([
			new Vector3(0, 0.28, 0),
			new Vector3(tip.x * 0.35, high * 0.75, tip.z * 0.35),
			tip,
		]);
		const leaf = new Mesh(new SphereGeometry(0.15, 18, 12), green);

		leaf.scale.set(0.75, 0.08, 1.25);
		leaf.position.copy(tip);
		leaf.rotation.set(0.5 + chance(i) * 0.4, Math.PI / 2 - turn, 0, 'YXZ');
		root.add(new Mesh(new TubeGeometry(stem, 14, 0.008, 6), green), leaf);
	}

	return root;
};

const buildClock = () => {
	const root = new Group();
	const black = ink('#0b0820');
	const hands = [
		[0.075, 0.014],
		[0.12, 0.009],
	].map(([long = 0, wide = 0]) => {
		const hand = new Mesh(new BoxGeometry(wide, long, 0.006).translate(0, long / 2 - 0.01, 0), black);

		hand.position.z = 0.03;

		return hand;
	});

	root.add(
		new Mesh(new CylinderGeometry(0.17, 0.17, 0.03, 40).rotateX(Math.PI / 2), ink('#f4ead6', { glow: 0.3 })),
		new Mesh(new TorusGeometry(0.17, 0.016, 10, 44), ink('#ff2d78')),
		...hands,
	);

	return { root, hands };
};

export const buildRoomProps = () => {
	const root = new Group();
	const dark = ink('#1d1740');
	const cream = ink('#f4ead6');
	const bulb = ink('#ffd98a', { glow: 1 });
	const clock = buildClock();
	const duck = buildDuck();
	const plant = buildPlant();
	const dummy = new Object3D();

	// 뒷벽. 포스터 셋, 네온 글자, 시계, 줄 전구.
	const neon = lettering('sudo\nmake', 0.2, '#ff5f9e', '#3a0a3e');

	neon.position.set(-1.22, 2.2, 2.6);
	clock.root.position.set(0.78, 2.4, 2.6);
	[poster('rocket'), poster('giant'), poster('wheel')].forEach((sheet, index) => {
		sheet.position.set([-1.95, 0.32, 1.2][index] ?? 0, [1.62, 1.78, 1.62][index] ?? 0, 2.62);
		sheet.rotation.set(0, Math.PI, [0.03, -0.04, 0.05][index] ?? 0);
		root.add(sheet);
	});
	neon.rotation.y = Math.PI;
	clock.root.rotation.y = Math.PI;
	root.add(neon, clock.root);

	const bulbs = new InstancedMesh(new SphereGeometry(0.026, 12, 10), bulb, BULBS);
	const sag = (index: number) => 2.82 - Math.abs(Math.sin((index / BULBS) * Math.PI * 4)) * 0.17;

	for (let i = 0; i < BULBS; i += 1) {
		dummy.position.set(-2.35 + (i / (BULBS - 1)) * 4.7, sag(i) - 0.03, 2.56);
		dummy.updateMatrix();
		bulbs.setMatrixAt(i, dummy.matrix);
	}

	const wire = new CatmullRomCurve3(
		Array.from({ length: BULBS }, (_, index) => new Vector3(-2.35 + (index / (BULBS - 1)) * 4.7, sag(index), 2.56)),
	);

	bulbs.frustumCulled = false;
	root.add(bulbs, new Mesh(new TubeGeometry(wire, 90, 0.006, 5), dark));

	// 왼쪽 벽의 화이트보드와 화분.
	const board = whiteboard();

	board.position.set(-2.415, 1.55, 1.1);
	board.rotation.y = Math.PI / 2;
	plant.position.set(-1.95, 0, 2.1);
	root.add(board, plant);

	// 책상 위. 쪽지, 오리, 스피커, 마우스, 공책, 전선.
	[
		{ sheet: memo('왜\n되지', '#ffe14d'), left: -0.39, tilt: 0.06 },
		{ sheet: memo('왜\n안돼', '#ff8fb8'), left: -0.315, tilt: -0.05 },
		{ sheet: memo('3시\n취침', '#8fe3ff'), left: 0.36, tilt: 0.08 },
	].forEach(({ sheet, left, tilt }) => {
		sheet.position.set(left, 0.852, -0.93);
		sheet.rotation.set(-0.12, 0, tilt);
		root.add(sheet);
	});
	duck.position.set(-0.3, DESK, -0.8);
	duck.rotation.y = 0.35;

	const speaker = new Group();

	speaker.add(new Mesh(new BoxGeometry(0.11, 0.2, 0.11), dark));
	[
		[-0.035, 0.036],
		[0.055, 0.02],
	].forEach(([lift = 0, radius = 0]) => {
		const cone = new Mesh(new TorusGeometry(radius, 0.007, 8, 28), cream);

		cone.position.set(0, lift, 0.056);
		speaker.add(cone);
	});
	speaker.position.set(-0.88, DESK + 0.1, -0.92);
	speaker.rotation.y = 0.35;

	const mouse = new Mesh(new SphereGeometry(0.03, 24, 16), cream);
	const book = new Mesh(new BoxGeometry(0.17, 0.014, 0.23), ink('#ff5a3c'));
	const page = new Mesh(new BoxGeometry(0.16, 0.006, 0.22), cream);
	const pen = new Mesh(
		new CylinderGeometry(0.004, 0.004, 0.14, 8).rotateZ(Math.PI / 2),
		ink('#00aaff', { glow: 0.4 }),
	);

	mouse.scale.set(0.9, 0.55, 1.5);
	mouse.position.set(0.315, DESK + 0.01, -0.5);
	book.position.set(-0.42, DESK + 0.007, -0.42);
	page.position.set(-0.42, DESK + 0.016, -0.42);
	pen.position.set(-0.41, DESK + 0.023, -0.4);
	[book, page].forEach((part) => {
		part.rotation.y = 0.28;
	});
	pen.rotation.y = 0.9;
	root.add(duck, speaker, mouse, book, page, pen);
	[
		[
			[-0.14, -0.61],
			[-0.2, -0.7],
			[-0.06, -0.76],
			[-0.1, -0.95],
		],
		[
			[0.315, -0.545],
			[0.34, -0.68],
			[0.24, -0.78],
			[0.3, -1.02],
		],
	].forEach((spots) => {
		const line = new CatmullRomCurve3(spots.map(([left = 0, depth = 0]) => new Vector3(left, DESK + 0.005, depth)));

		root.add(new Mesh(new TubeGeometry(line, 40, 0.0042, 6), dark));
	});

	// 바닥. 구겨 던진 종이와 피자 상자.
	for (let i = 0; i < 12; i += 1) {
		const ball = new Mesh(new IcosahedronGeometry(0.05 + chance(i) * 0.02, 0), cream);

		ball.position.set(-1.5 + chance(i * 3) * 1.1, 0.04, -0.9 + chance(i * 5) * 1.9);
		ball.rotation.set(chance(i) * 3, chance(i * 7) * 3, 0);
		root.add(ball);
	}

	for (let i = 0; i < 3; i += 1) {
		const pizza = new Mesh(new BoxGeometry(0.42, 0.05, 0.42), ink(i % 2 ? '#ff5a3c' : '#e8b878'));

		pizza.position.set(1.45, 0.03 + i * 0.053, 0.5);
		pizza.rotation.y = i * 0.24;
		root.add(pizza);
	}

	const pose = (time: number) => {
		// 정전이면 줄 전구와 네온이 함께 꺼지고, 거리에 첫 화면이 켜질 때 돌아온다.
		const lit = time < FILM.outAt || time >= FILM.screensAt + FILM.screenLand;

		neon.visible = lit;
		dial(bulb, 'uGlow', lit ? 1 : 0.05);
		// 시계는 영화보다 훨씬 빨리 돈다. 밤이 통째로 지나간다.
		clock.hands.forEach((hand, index) => {
			hand.rotation.z = -time * (index ? 1.2 : 0.1) - 0.6;
		});
	};

	return { root, pose };
};
