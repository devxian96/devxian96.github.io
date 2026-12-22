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
	PlaneGeometry,
	SphereGeometry,
	TorusGeometry,
	TubeGeometry,
	Vector3,
} from 'three';
import type { BufferGeometry } from 'three';
import { FILM } from '@/constants/film';
import { dial, ink } from '@/utils/film/ink';
import { chance, TAU } from '@/utils/film/math';
import { memo, poster, whiteboard } from '@/utils/film/prints';
import { bake, capsule, carve, egg, melt } from '@/utils/film/sculpt';
import { fuse, slab, turned } from '@/utils/film/shapes';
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

/** 잎 하나. 가운데 맥을 따라 접히고 끝이 처지며, 몬스테라처럼 가장자리가 갈라진다. 뿌리가 원점이고 +z로 뻗는다. */
const leafShape = (long: number, wide: number) => {
	const shape = new PlaneGeometry(2, 1, 8, 26);
	const spots = shape.getAttribute('position');

	for (let i = 0; i < spots.count; i += 1) {
		const [side, along] = [spots.getX(i), spots.getY(i) + 0.5];
		const notch = along > 0.2 && along < 0.86 ? Math.max(0, Math.sin(along * 34)) ** 3 * 0.45 : 0;
		const spread = Math.sin(Math.PI * along ** 0.62) ** 0.8 * wide * (1 - (Math.abs(side) > 0.6 ? notch : 0));

		spots.setXYZ(
			i,
			side * spread,
			Math.abs(side) * spread * 0.32 - along ** 2 * long * 0.42,
			along * long * (1 - along * 0.12),
		);
	}

	shape.computeVertexNormals();

	return shape;
};

/** 잎이 넓은 화분. */
const buildPlant = () => {
	const root = new Group();
	const stems: BufferGeometry[] = [];
	const leaves: BufferGeometry[] = [];

	for (let i = 0; i < 13; i += 1) {
		const turn = i * 2.4 + chance(i * 3) * 0.6;
		const high = 0.5 + (i / 13) * 0.62 + chance(i * 5) * 0.12;
		const reach = 0.26 - (i / 13) * 0.14;
		const tip = new Vector3(Math.sin(turn) * reach, high, Math.cos(turn) * reach);

		stems.push(
			new TubeGeometry(
				new CatmullRomCurve3([
					new Vector3(Math.sin(turn) * 0.03, 0.26, Math.cos(turn) * 0.03),
					new Vector3(tip.x * 0.4, high * 0.72, tip.z * 0.4),
					tip,
				]),
				12,
				0.0075,
				6,
			),
		);
		leaves.push(
			leafShape(0.3 + chance(i * 7) * 0.1, 0.13 + chance(i * 11) * 0.03)
				.rotateX(-0.25 - chance(i) * 0.3)
				.rotateY(turn)
				.translate(tip.x, tip.y, tip.z),
		);
	}

	root.add(
		new Mesh(
			turned([[0, 0], [0.12, 0], [0.13, 0.015], [0.165, 0.24], [0.185, 0.245], [0.188, 0.3], [0.17, 0.302], [0.16, 0.27]], 36), // prettier-ignore
			ink('#f4ead6'),
		),
		new Mesh(
			turned(
				[
					[0.162, 0.268],
					[0.1, 0.276],
					[0, 0.28],
				],
				24,
			),
			ink('#4a2a3e', { gloss: 0.2 }),
		),
		new Mesh(fuse(...stems), ink('#157a6c')),
		new Mesh(fuse(...leaves), ink('#22b394', { gloss: 0.35 })),
	);

	return root;
};

/** 꽂아 둔 책. 표지와 책등 사이로 속지가 보인다. 책등은 -x를 본다. */
const buildBooks = () => {
	const covers = ['#ff2d78', '#f4ead6', '#6f7fd8', '#ff9a3d', '#1fa38c'].map((color) => ({
		tint: ink(color),
		parts: [] as BufferGeometry[],
	}));
	const pages: BufferGeometry[] = [];
	const labels: BufferGeometry[] = [];

	[1.515, 1.965].forEach((floor, shelf) => {
		let edge = -1.22;

		for (let i = 0; i < 13; i += 1) {
			const pick = shelf * 13 + i;
			const thick = 0.024 + chance(pick + 40) * 0.032;
			const tall = 0.21 + chance(pick) * 0.12;
			const deep = 0.16 + chance(pick + 9) * 0.05;
			// 줄 끝의 책은 옆 책에 기댄다.
			const lean = i === 12 ? -0.24 : 0;
			const place = (part: BufferGeometry) =>
				part.rotateX(lean).translate(1.76 + deep / 2, floor, edge + thick / 2 + (lean ? 0.03 : 0));
			const side = thick / 2 - 0.0022;

			covers[Math.floor(chance(pick * 3 + 1) * covers.length)]?.parts.push(
				place(
					fuse(
						slab(0.007, tall, thick, 0.003).translate(-deep / 2, tall / 2, 0),
						slab(deep, tall, 0.0044, 0.0015).translate(0, tall / 2, side),
						slab(deep, tall, 0.0044, 0.0015).translate(0, tall / 2, -side),
					),
				),
			);
			pages.push(
				place(new BoxGeometry(deep - 0.012, tall - 0.014, thick - 0.008).translate(-0.002, tall / 2, 0)),
			);

			if (chance(pick * 7) < 0.6) {
				labels.push(
					place(
						new BoxGeometry(0.002, tall * 0.2, thick * 0.7).translate(-deep / 2 - 0.0036, tall * 0.68, 0),
					),
				);
			}

			edge += thick + 0.0015;
		}
	});

	return [
		...covers.filter(({ parts }) => parts.length).map(({ parts, tint }) => new Mesh(fuse(...parts), tint)),
		new Mesh(fuse(...pages), ink('#fff6e2')),
		new Mesh(fuse(...labels), ink('#ffd23f')),
	];
};

/** 구겨 던진 종이. 모서리마다 다르게 눌려 있다. */
const crumple = (seed: number) => {
	const shape = new IcosahedronGeometry(0.042 + chance(seed) * 0.014, 2);
	const spots = shape.getAttribute('position');

	for (let i = 0; i < spots.count; i += 1) {
		const [left, lift, depth] = [spots.getX(i), spots.getY(i), spots.getZ(i)];
		// 같은 꼭짓점을 나눠 가진 면들이 벌어지지 않게 자리로 값을 뽑는다.
		const dent = 0.72 + 0.42 * chance(Math.round(left * 900) * 7 + Math.round(lift * 900) * 13 + Math.round(depth * 900) * 29 + seed); // prettier-ignore

		spots.setXYZ(i, left * dent, lift * dent, depth * dent);
	}

	shape.computeVertexNormals();

	return shape;
};

/** 책장과 바닥의 큰 물건들. */
const buildFloor = () => {
	const root = new Group();
	const cream = ink('#f4ead6');
	const boxes = Array.from({ length: 3 }, (_, index) => {
		const place = (part: BufferGeometry) => part.rotateY(index * 0.24).translate(1.45, 0.028 + index * 0.053, 0.5);

		return {
			base: place(slab(0.41, 0.03, 0.41, 0.004).translate(0, -0.01, 0)),
			lid: place(slab(0.425, 0.022, 0.425, 0.005).translate(0, 0.0135, 0)),
		};
	});
	const lid = lettering('PIZZA', 0.11, '#ff2d78', '#f4ead6');
	const planks = Array.from({ length: 24 }, (_, index) => [
		new BoxGeometry(0.0045, 0.001, 4.4).translate(-2.4 + index * 0.21, 0.0008, 0.4),
		...[0, 1].map(
			(half) =>
			new BoxGeometry(0.21, 0.001, 0.0045).translate(-2.295 + index * 0.21, 0.0008, -1.6 + half * 2.2 + chance(index * 5 + half) * 2), // prettier-ignore
		),
	]).flat();

	lid.rotation.set(-Math.PI / 2, 0, 0.48 + 0.2);
	lid.position.set(1.45, 0.161, 0.5);
	root.add(
		...buildBooks(),
		lid,
		new Mesh(fuse(...boxes.map(({ base }) => base)), ink('#d9a066')),
		new Mesh(fuse(...boxes.map((part) => part.lid)), ink('#f0c48c')),
		new Mesh(fuse(...planks), ink('#5a2c48')),
		// 의자 밑의 둥근 깔개.
		new Mesh(
			turned(
				[
					[0, 0.006],
					[0.66, 0.006],
					[0.665, 0.001],
				],
				64,
			).translate(0, 0, 0.08),
			ink('#2f7fb8'),
		),
		new Mesh(turned([[0.665, 0.002], [0.668, 0.008], [0.76, 0.008], [0.77, 0.001]], 64).translate(0, 0, 0.08), cream), // prettier-ignore
		// 휴지통과, 들어가지 못한 종이들.
		new Mesh(
			turned([[0, 0.004], [0.098, 0.004], [0.1, 0], [0.128, 0.27], [0.136, 0.274], [0.136, 0.288], [0.124, 0.288], [0.122, 0.274], [0.1, 0.03]], 32).translate(-1.3, 0, -0.75), // prettier-ignore
			ink('#4a3bb0'),
		),
		new Mesh(
			fuse(
				...Array.from({ length: 12 }, (_, index) =>
					index < 4
						? crumple(index).translate(-1.3 + (chance(index) - 0.5) * 0.12, 0.24 + index * 0.02, -0.75 + (chance(index + 9) - 0.5) * 0.12) // prettier-ignore
						: crumple(index).translate(
								-1.55 + chance(index * 3) * 0.95,
								0.034,
								-0.55 + chance(index * 5) * 1.5,
							),
				),
			),
			cream,
		),
	);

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
		new Mesh(
			fuse(
				...Array.from({ length: 12 }, (_, index) =>
					new BoxGeometry(0.007, index % 3 ? 0.014 : 0.028, 0.004)
						.translate(0, 0.136, 0.018)
						.rotateZ((index / 12) * TAU),
				),
				new CylinderGeometry(0.01, 0.01, 0.022, 16).rotateX(Math.PI / 2).translate(0, 0, 0.026),
			),
			black,
		),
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
	root.add(board, plant, buildFloor());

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

	speaker.add(new Mesh(slab(0.11, 0.2, 0.11, 0.014), dark));
	[
		[-0.035, 0.036],
		[0.055, 0.02],
	].forEach(([lift = 0, radius = 0]) => {
		const cone = new Mesh(new TorusGeometry(radius, 0.007, 8, 28), cream);

		const drum = new Mesh(
			turned([[0, 0.004], [radius * 0.34, 0.002], [radius * 0.42, -0.006], [radius * 0.95, 0.001]], 28).rotateX(Math.PI / 2), // prettier-ignore
			ink('#6f7fd8'),
		);

		cone.position.set(0, lift, 0.056);
		drum.position.set(0, lift, 0.057);
		speaker.add(cone, drum);
	});
	speaker.position.set(-0.88, DESK + 0.1, -0.92);
	speaker.rotation.y = 0.35;

	const shell = egg([0, 0, 0], [0.0275, 0.0185, 0.045]);
	const waist = [-1, 1].map((side) => egg([side * 0.043, 0.004, 0.004], [0.018, 0.02, 0.03]));
	const seam = capsule([0, 0.019, -0.05], [0, 0.0195, -0.004], 0.0022);
	// 엄지 자리가 들어가고 단추 사이에 골이 파인 마우스.
	const mouse = new Mesh(
		bake(
			(left, lift, depth) =>
				carve(
					waist.reduce((sum, part) => carve(sum, part(left, lift, depth), 0.008), shell(left, lift, depth)),
					Math.min(seam(left, lift, depth), Math.hypot(lift - 0.0165, depth + 0.004) - 0.0016),
					0.002,
				),
			[-0.034, -0.024, -0.052],
			[0.034, 0.024, 0.052],
			0.0024,
		),
		cream,
	);
	const roller = new Mesh(
		new CylinderGeometry(0.007, 0.007, 0.006, 18).rotateZ(Math.PI / 2),
		ink('#ff2d78', { glow: 1 }),
	);

	roller.position.set(0, 0.0145, -0.024);
	mouse.add(roller);
	const rings = Array.from({ length: 9 }, (_, index) =>
		new TorusGeometry(0.009, 0.0016, 6, 14).translate(-0.082, 0.008, -0.092 + index * 0.023),
	);
	const book = new Mesh(slab(0.17, 0.014, 0.23, 0.004), ink('#ff5a3c'));
	const coil = new Mesh(fuse(...rings), dark);

	book.add(coil);

	const page = new Mesh(new BoxGeometry(0.16, 0.006, 0.22), cream);
	const pen = new Mesh(
		new CylinderGeometry(0.004, 0.004, 0.14, 8).rotateZ(Math.PI / 2),
		ink('#00aaff', { glow: 0.4 }),
	);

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
			[-0.14, -0.67],
			[-0.19, -0.74],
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
