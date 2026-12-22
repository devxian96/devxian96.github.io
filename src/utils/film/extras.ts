import {
	BoxGeometry,
	ConeGeometry,
	CylinderGeometry,
	ExtrudeGeometry,
	Group,
	LatheGeometry,
	Mesh,
	Shape,
	SphereGeometry,
	TorusGeometry,
	Vector2,
} from 'three';
import type { Object3D } from 'three';
import { ink } from '@/utils/film/ink';
import { buildKitty } from '@/utils/film/kitty';
import { backOut, chance, pulse, ramp, TAU } from '@/utils/film/math';
import { fuse, slab, turned } from '@/utils/film/shapes';
import { facing, lettering } from '@/utils/film/sheets';
import { EXTRA_POP, EXTRA_STEP, extraAt, LOT, STREET } from '@/utils/film/story';

/**
 * 본편이 끝난 뒤의 덤. 큰길 끝 빈 땅에 "무엇을 만들까요"의 답이 될 만한 것들이 하나씩 솟는다.
 * 로켓은 날아가고, 관람차는 돌고, 고양이는 쳐다본다. 셋이 끝나면 처음부터 되풀이한다.
 */

interface Extra {
	root: Object3D;
	/** `phase`는 이 차례가 시작되고 지난 시간(초). */
	pose: (phase: number) => void;
}

const buildRocket = (): Extra => {
	const root = new Group();
	const ship = new Group();
	const cream = ink('#f4ead6');
	const pink = ink('#ff2d78');
	const dark = ink('#33258a');
	const fire = ink('#ffe14d', { glow: 1 });
	const hull = [
		[0, 18],
		[0.9, 16.4],
		[2, 13.4],
		[2.6, 9.6],
		[2.5, 6],
		[1.9, 3.2],
		[1.5, 2.6],
		[0, 2.6],
	].map(([wide, lift]) => new Vector2(wide, lift));
	const flame = new Mesh(new ConeGeometry(1.4, 7, 20).rotateX(Math.PI), fire);
	const nose = new Mesh(new ConeGeometry(1.62, 4.2, 32), pink);
	const port = new Mesh(new TorusGeometry(1.05, 0.3, 12, 32), pink);
	const glass = new Mesh(new SphereGeometry(1, 24, 16), ink('#00aaff', { glow: 0.6 }));
	const noise = facing(lettering('슈우웅', 3.4, '#ffe14d'), 0.2);

	nose.position.y = 16.7;
	port.position.set(0, 10.6, 2.45);
	glass.position.set(0, 10.6, 2.1);
	glass.scale.z = 0.5;
	flame.position.y = -0.6;
	ship.add(new Mesh(new LatheGeometry(hull, 40), cream), nose, port, glass, flame);
	// 뒤로 휘어 바닥을 짚는 날개.
	const blade = new Shape();

	blade.moveTo(1.7, 6.6);
	blade.quadraticCurveTo(3.6, 5.6, 4.6, 0.2);
	blade.lineTo(3.7, 0.2);
	blade.quadraticCurveTo(3.1, 2.4, 1.5, 2.8);

	const wing = new ExtrudeGeometry(blade, { depth: 0.36, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -0.18); // prettier-ignore

	ship.add(
		// 동체 이음 띠와 창 둘레의 볼트.
		new Mesh(
			fuse(
				new TorusGeometry(2.03, 0.11, 8, 48).rotateX(Math.PI / 2).translate(0, 13.4, 0),
				new TorusGeometry(2.56, 0.1, 8, 48).rotateX(Math.PI / 2).translate(0, 7.6, 0),
				new TorusGeometry(2.42, 0.1, 8, 48).rotateX(Math.PI / 2).translate(0, 5.4, 0),
				...Array.from(
					{ length: 8 },
					(_, index) =>
					new SphereGeometry(0.13, 8, 6).translate(Math.cos((index / 8) * TAU) * 1.62, 10.6 + Math.sin((index / 8) * TAU) * 1.62, 2.42), // prettier-ignore
				),
			),
			dark,
		),
		new Mesh(turned([[2.53, 5.7], [2.57, 6.5], [2.58, 7.3]], 48), pink), // prettier-ignore
		// 엔진 종.
		new Mesh(turned([[0.9, 2.7], [0.75, 2.2], [1.1, 1.3], [1.6, 0.7], [1.45, 0.7], [0.9, 1.4]], 32), dark), // prettier-ignore
		new Mesh(fuse(new CylinderGeometry(0.05, 0.09, 2, 8).translate(0, 19.6, 0), new SphereGeometry(0.2, 12, 10).translate(0, 20.6, 0)), dark), // prettier-ignore
	);
	[0, 1, 2, 3].forEach((index) => {
		const fin = new Mesh(wing, pink);
		const arm = new Group();

		arm.rotation.y = (index * TAU) / 4 + TAU / 8;
		arm.add(fin);
		ship.add(arm);
	});

	const smoke = Array.from({ length: 14 }, (_, index) => {
		const puff = new Mesh(new SphereGeometry(1.5, 18, 14), cream);

		root.add(puff);

		return {
			puff,
			angle: chance(index * 3) * TAU,
			speed: 3 + chance(index * 5) * 4,
			wait: chance(index * 7) * 0.5,
		};
	});

	noise.position.set(7, 12, 4);
	root.add(ship, noise);

	const pose = (phase: number) => {
		const launch = 2.3;
		const flight = Math.max(phase - launch, 0);
		const tremble = phase > launch - 0.6 && phase < launch + 0.8 ? Math.sin(phase * 90) * 0.12 : 0;

		ship.position.set(tremble, flight ** 2.4 * 9, 0);
		flame.visible = phase > launch - 0.5;
		flame.scale.set(1, 0.7 + Math.sin(phase * 60) * 0.15 + flight * 0.5, 1);
		noise.visible = phase > launch && phase < launch + 1.2;
		smoke.forEach(({ puff, angle, speed, wait }) => {
			const age = phase - launch + 0.4 - wait;

			puff.visible = age > 0 && age < 2;
			puff.position.set(Math.cos(angle) * speed * age, 0.8 + age * 0.8, Math.sin(angle) * speed * age);
			puff.scale.setScalar(Math.max(pulse(age, -0.3, 2.3), 0.01) * 1.5);
		});
	};

	return { root, pose };
};

const buildWheel = (): Extra => {
	const root = new Group();
	const wheel = new Group();
	const cream = ink('#f4ead6');
	const blue = ink('#2f6df0');
	const tints = ['#ff2d78', '#ffe14d', '#00aaff', '#ff7a3d'].map((color) => ink(color, { glow: 0.35 }));
	const radius = 8;
	const noise = facing(lettering('빙글빙글', 2.6, '#ffffff'), -0.14);

	wheel.position.y = 11.5;
	[-0.9, 0.9].forEach((depth) => {
		const rim = new Mesh(new TorusGeometry(radius, 0.26, 10, 72), cream);

		rim.position.z = depth;
		wheel.add(rim);
	});

	// 두 테를 잇는 살과 가운데 축, 테를 따라 켜진 전구.
	wheel.add(
		new Mesh(
			fuse(
				...[-0.9, 0.9].map((depth) => new TorusGeometry(radius * 0.62, 0.11, 8, 60).translate(0, 0, depth)),
				...Array.from({ length: 20 }, (_, index) => {
					const angle = (index / 20) * TAU;

					return new BoxGeometry(0.16, 0.16, 1.8).translate(
						Math.cos(angle) * radius,
						Math.sin(angle) * radius,
						0,
					);
				}),
			),
			cream,
		),
		new Mesh(
			fuse(
				new CylinderGeometry(1.15, 1.15, 0.5, 28).rotateX(Math.PI / 2).translate(0, 0, 1.15),
				new CylinderGeometry(0.42, 0.42, 4.2, 20).rotateX(Math.PI / 2),
			),
			blue,
		),
		new Mesh(
			fuse(
				...Array.from({ length: 30 }, (_, index) => {
					const angle = (index / 30) * TAU;

					return new SphereGeometry(0.2, 10, 8).translate(
						Math.cos(angle) * radius,
						Math.sin(angle) * radius,
						1.2,
					);
				}),
			),
			ink('#ffe14d', { glow: 1 }),
		),
	);

	const roofShape = new ConeGeometry(1.3, 0.8, 18).translate(0, -0.42, 0);
	const tub = turned([[0, -2.5], [0.7, -2.46], [0.98, -2.2], [1.02, -1.55], [0.94, -1.55], [0.9, -2.1], [0, -2.2]], 24); // prettier-ignore
	const posts = fuse(
		...[0, 1, 2, 3, 4, 5].map(
			(index) =>
			new CylinderGeometry(0.05, 0.05, 1, 6).translate(Math.cos((index / 6) * TAU) * 0.94, -1.2, Math.sin((index / 6) * TAU) * 0.94), // prettier-ignore
		),
		new TorusGeometry(0.98, 0.07, 6, 24).rotateX(Math.PI / 2).translate(0, -1.55, 0),
		new CylinderGeometry(0.07, 0.07, 0.6, 8).translate(0, -0.1, 0),
	);
	const shell = fuse(tub, roofShape);
	const cabins = Array.from({ length: 10 }, (_, index) => {
		const angle = (index / 10) * TAU;
		const spoke = new Mesh(new CylinderGeometry(0.12, 0.12, radius, 8), cream);
		const cabin = new Group();
		const tint = tints[index % tints.length];

		spoke.position.set((Math.cos(angle) * radius) / 2, (Math.sin(angle) * radius) / 2, 0);
		spoke.rotation.z = angle - Math.PI / 2;
		cabin.add(new Mesh(shell, tint), new Mesh(posts, cream));
		cabin.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
		wheel.add(spoke, cabin);

		return cabin;
	});

	[-1.6, 1.6].forEach((depth) => {
		[-1, 1].forEach((side) => {
			const leg = new Mesh(new CylinderGeometry(0.3, 0.45, 12.6, 10), blue);

			leg.position.set(side * 2.6, 5.8, depth);
			leg.rotation.z = side * 0.42;
			root.add(leg);
		});
	});
	noise.position.set(-7.5, 10, 8);
	// 승강장, 계단, 매표소.
	const booth = new Mesh(slab(2, 2.6, 1.8, 0.12).translate(4.9, 2.1, 1.6), cream);
	const canopy = new Mesh(new ConeGeometry(1.8, 1.1, 4).rotateY(Math.PI / 4).translate(4.9, 3.95, 1.6), tints[0]);

	root.add(
		wheel,
		new Mesh(
			fuse(
				slab(14, 0.8, 6, 0.12).translate(0, 0.4, 0),
				slab(5, 0.5, 1.2, 0.08).translate(0, 0.25, 3.5),
				slab(9, 0.35, 0.35, 0.08).translate(0, 5, 1.6),
			),
			blue,
		),
		booth,
		canopy,
		new Mesh(new BoxGeometry(1.2, 0.9, 0.1).translate(4.9, 2.3, 2.52), ink('#ffe14d', { glow: 1 })),
		noise,
	);

	const pose = (phase: number) => {
		const turn = -phase * 1.1;

		wheel.rotation.z = turn;
		cabins.forEach((cabin, index) => {
			cabin.rotation.z = -turn + Math.sin(phase * 5 + index) * 0.12;
		});
		noise.visible = phase > 1.5 && phase < 3.4;
	};

	return { root, pose };
};

const buildGiant = (): Extra => {
	const root = new Group();
	const kitty = buildKitty();
	const noise = facing(lettering('야옹?', 3.6, '#ffe14d'), 0.16);

	// 방에 있던 그 고양이의 60배.
	kitty.root.scale.setScalar(60);
	noise.position.set(-8.5, 13, 8);
	root.add(kitty.root, noise);

	const pose = (phase: number) => {
		const peek = Math.sin(Math.min(Math.max(phase - 1.3, 0) * 2.4, Math.PI)) * 0.5;

		kitty.face.rotation.set(0.16, peek, ramp(phase, 2.6, 0.25) * 0.28);
		kitty.eyes.forEach((ball) => {
			ball.scale.y = Math.max(0.08, 1 - Math.max(pulse(phase, 2, 0.24), pulse(phase, 3.7, 0.24)) * 1.2);
		});
		noise.visible = phase > 2.7 && phase < 3.9;
	};

	return { root, pose };
};

/** 빈 땅. 흙바닥과 울타리, 크레인, 그리고 "비어 있음" 팻말. */
const buildLot = () => {
	const root = new Group();
	const crane = new Group();
	const jib = new Group();
	const board = new Group();
	const hook = new Group();
	const yellow = ink('#ffd23f');
	const soil = ink('#8a4b5e');
	const cream = ink('#f4ead6');
	const dark = ink('#1d1740');
	const words = lettering('비어\n있음', 2.7, '#0b0820', '#f4ead6');
	const bar = (wide: number, tall: number, left: number, lift: number, depth = 0, turn = 0) =>
		new BoxGeometry(wide, tall, 0.3).rotateZ(turn).translate(left, lift, depth);
	/** 앞뒤 두 면을 지그재그로 잇는 살. 옆면에도 같은 살을 세워 속이 빈 네모 기둥으로 보이게 한다. */
	const lattice = Array.from({ length: 16 }, (_, index) => {
		const lift = 1.4 + index * 2.05;
		const turn = index % 2 ? 0.8 : -0.8;

		return [
			...[-0.9, 0.9].map((depth) => bar(2.5, 0.2, 0, lift, depth, turn)),
			...[-0.9, 0.9].map((left) => bar(2.5, 0.2, 0, lift, left, turn).rotateY(Math.PI / 2)),
		];
	}).flat();

	// 크레인. 기둥은 네모, 팔은 세모로 짠다. 조종실과 평형추가 팔 뿌리에 붙는다.
	crane.position.set(-15, 0, -8);
	crane.add(
		new Mesh(
			fuse(
				...[-0.9, 0.9].flatMap((left) => [-0.9, 0.9].map((depth) => bar(0.36, 34, left, 17, depth))),
				...lattice,
				new BoxGeometry(4, 0.7, 4).translate(0, 0.35, 0),
			),
			yellow,
		),
		jib,
	);
	jib.position.y = 34;
	jib.add(
		new Mesh(
			fuse(
				...[-0.7, 0.7].map((depth) => bar(30, 0.3, 8, 0, depth)),
				bar(26, 0.3, 8, 1.9),
				...Array.from({ length: 16 }, (_, index) => index).flatMap((index) =>
					[-1, 1].map((side) =>
						new BoxGeometry(2.4, 0.18, 0.18)
							.rotateZ(index % 2 ? 0.85 : -0.85)
							.rotateX(side * 0.36)
							.translate(-5.6 + index * 1.75, 0.95, side * 0.35),
					),
				),
				// 꼭대기와 팔 끝, 평형추를 잇는 줄.
				bar(0.4, 5.4, 0, 2.7),
				bar(17.4, 0.13, 8.4, 3.7, 0, -0.2),
				bar(7.4, 0.13, -3.4, 3.4, 0, 0.62),
			),
			yellow,
		),
		new Mesh(
			fuse(
				new BoxGeometry(2.6, 2.6, 2).translate(-5.8, -1, 0),
				new BoxGeometry(1.5, 1.8, 1.5).translate(1.7, -1.1, 1),
			),
			dark,
		),
		hook,
	);
	hook.position.x = 19;
	hook.add(new Mesh(fuse(bar(0.14, 9, 0, -4.5), bar(1.2, 1.2, 0, -9.4, 0, Math.PI / 4)), yellow));

	words.position.set(0, 7, 0.4);
	board.add(
		new Mesh(new BoxGeometry(9, 7, 0.6).translate(0, 7, 0), cream),
		new Mesh(new BoxGeometry(0.7, 4, 0.6).translate(-2.6, 2, 0), dark),
		new Mesh(new BoxGeometry(0.7, 4, 0.6).translate(2.6, 2, 0), dark),
		words,
	);
	root.add(crane, board, new Mesh(new BoxGeometry(30, 0.4, 22), soil));

	// 공사장 가림막. 판마다 색이 번갈고 뒤에 기둥이 선다.
	[yellow, dark].forEach((tint, odd) => {
		root.add(
			new Mesh(
				fuse(
					...Array.from({ length: 11 }, (_, index) => index)
						.filter((index) => index % 2 !== odd)
						.flatMap((index) => [
							new BoxGeometry(2.45, 1.5, 0.16).translate(-13 + index * 2.6, 1.1, 11),
							new BoxGeometry(0.16, 1.9, 0.16).translate(-14.3 + index * 2.6, 1.1, 10.85),
						]),
				),
				tint,
			),
		);
	});

	const pose = (time: number) => {
		const phase = extraAt(time)?.phase;
		// 무언가 솟으면 팻말이 튕겨 날아갔다가, 차례가 끝나면 다시 꽂힌다.
		const thrown = phase === undefined ? 0 : Math.max(phase - EXTRA_POP, 0);

		jib.rotation.y = Math.sin(time * 0.35) * 0.5 - 0.35;
		hook.rotation.z = Math.sin(time * 1.3) * 0.08;
		board.visible = thrown < 1.2;
		board.position.set(thrown * 16, thrown * 34 - thrown ** 2 * 26, thrown * 10);
		board.rotation.z = -thrown * 7;
		board.scale.y = phase === undefined ? 1 : Math.max(backOut(ramp(phase, 0, 0.3)), 0.001);
	};

	return { root, pose };
};

export const buildExtras = () => {
	const root = new Group();
	const lot = buildLot();
	const extras = [buildRocket(), buildWheel(), buildGiant()];

	root.position.set(0, STREET, LOT);
	root.add(lot.root, ...extras.map((extra) => extra.root));

	const pose = (time: number) => {
		const now = extraAt(time);

		lot.pose(time);
		extras.forEach((extra, index) => {
			const here = now?.index === index && now.phase >= EXTRA_POP;

			extra.root.visible = here;

			if (here) {
				// 납작한 데서 튀어 오르고, 차례가 끝나면 다시 땅으로 접힌다.
				const rise = backOut(ramp(now.phase, EXTRA_POP, 0.4));
				const tall = rise * (1 - ramp(now.phase, EXTRA_STEP - 0.18, 0.16));

				extra.root.scale.set(1 + (1 - rise) * 0.4, Math.max(tall, 0.001), 1 + (1 - rise) * 0.4);
				extra.pose(now.phase);
			}
		});
	};

	return { root, pose };
};
