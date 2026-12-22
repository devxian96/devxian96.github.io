import { CapsuleGeometry, Group, Mesh, SphereGeometry, TorusGeometry } from 'three';
import { ink } from '@/utils/film/ink';
import { bake, capsule, carve, egg, melt } from '@/utils/film/sculpt';
import type { Field } from '@/utils/film/sculpt';

/** 고양이. 앞(+z)을 보고 앉는다. 청년이 무엇을 하든 지켜보는 관객이다. */

const SIDES = [-1, 1] as const;

const bodyField = (): Field => {
	const lump = egg([0, 0.07, -0.036], [0.074, 0.07, 0.084]);
	const parts = [
		// 가슴, 목.
		egg([0, 0.135, 0.012], [0.05, 0.085, 0.052]),
		egg([0, 0.2, 0.014], [0.04, 0.05, 0.04]),
		...SIDES.flatMap((side) => [
			// 어깨, 앞다리, 뒷다리 허벅지와 발.
			egg([side * 0.032, 0.128, 0.02], [0.027, 0.052, 0.034]),
			capsule([side * 0.031, 0.12, 0.036], [side * 0.026, 0.024, 0.06], 0.019, 0.0125),
			egg([side * 0.062, 0.056, -0.008], [0.034, 0.052, 0.06]),
			capsule([side * 0.068, 0.013, 0.02], [side * 0.066, 0.012, 0.062], 0.0145, 0.0135),
		]),
	];
	const paws = SIDES.flatMap((side) => [
		egg([side * 0.026, 0.0145, 0.071], [0.0175, 0.0145, 0.021]),
		...[-0.0105, 0, 0.0105].map((toe) =>
			egg([side * 0.026 + toe, 0.011, 0.088 - Math.abs(toe) * 0.3], [0.0066, 0.0095, 0.009]),
		),
	]);
	// 몸을 감고 앞으로 돌아온 꼬리.
	const tail = [
		capsule([0.035, 0.026, -0.105], [0.105, 0.02, -0.075], 0.018, 0.0165),
		capsule([0.105, 0.02, -0.075], [0.132, 0.018, 0.0], 0.0165, 0.0155),
		capsule([0.132, 0.018, 0.0], [0.115, 0.018, 0.075], 0.0155, 0.0145),
		capsule([0.115, 0.018, 0.075], [0.082, 0.026, 0.112], 0.0145, 0.0095),
	];

	return (left, lift, depth) => {
		const trunk = parts.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.016), lump(left, lift, depth));
		const feet = paws.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.004), trunk);

		return tail.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.007), feet);
	};
};

const headField = (): Field => {
	const skull = egg([0, 0.004, -0.004], [0.06, 0.051, 0.052]);
	const flesh = SIDES.flatMap((side) => [
		egg([side * 0.031, -0.014, 0.014], [0.031, 0.026, 0.031]),
		// 볼 옆으로 삐친 털.
		capsule([side * 0.043, -0.012, 0.004], [side * 0.08, -0.024, -0.008], 0.014, 0.0028),
		capsule([side * 0.038, -0.026, 0.004], [side * 0.067, -0.044, -0.004], 0.013, 0.0026),
	]);
	const snout = [
		...SIDES.map((side) => egg([side * 0.0105, -0.0195, 0.043], [0.0155, 0.0125, 0.0145])),
		egg([0, -0.0335, 0.035], [0.012, 0.009, 0.0115]),
		capsule([0, 0.012, 0.043], [0, -0.008, 0.052], 0.0075, 0.007),
	];
	const ears = SIDES.map((side) => ({
		shell: capsule([side * 0.034, 0.034, -0.008], [side * 0.052, 0.094, -0.012], 0.026, 0.0028),
		bowl: capsule([side * 0.036, 0.036, 0.014], [side * 0.051, 0.084, -0.001], 0.0165, 0.003),
	}));

	return (left, lift, depth) => {
		let head = flesh.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.014), skull(left, lift, depth));

		ears.forEach(({ shell, bowl }) => {
			// 원뿔을 앞뒤로 눌러 얇은 귓바퀴로 만든다.
			head = melt(
				head,
				carve(shell(left, lift, (depth + 0.01) * 1.5 - 0.01) * 0.66, bowl(left, lift, depth), 0.004),
				0.009,
			);
		});

		return snout.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.006), head);
	};
};

/** 몸 위에 얇게 덧입힌 흰 털. `where` 안쪽만 덮는다. */
const patch =
	(skin: Field, where: Field): Field =>
	(left, lift, depth) =>
		Math.max(skin(left, lift, depth) - 0.0016, where(left, lift, depth));

const buildEye = (side: number) => {
	const ball = new Group();
	const line = new Mesh(new SphereGeometry(0.014, 14, 12), ink('#0b0820', { glow: 1 }));
	const lid = new Mesh(new SphereGeometry(0.0195, 20, 16), ink('#0b0820'));
	const spark = new Mesh(new SphereGeometry(0.0031, 10, 8), ink('#fffaf0', { glow: 1 }));

	// 살짝 치켜 올라간 눈매.
	ball.position.set(side * 0.0262, 0.0075, 0.0355);
	ball.rotation.set(0, side * 0.24, side * 0.16);
	lid.scale.set(1.04, 0.88, 0.7);
	lid.position.z = -0.0005;
	line.position.z = 0.0052;
	line.scale.set(0.3, 0.86, 0.9);
	spark.position.set(0.0045, 0.0062, 0.0165);
	ball.add(new Mesh(new SphereGeometry(0.0165, 20, 16), ink('#ffe14d', { glow: 1 })), lid, line, spark);

	return ball;
};

const sculptKitty = () => {
	const body = bodyField();
	const head = headField();
	const bib = egg([0, 0.158, 0.07], [0.023, 0.058, 0.042]);
	const mask = egg([0, -0.027, 0.054], [0.0265, 0.0165, 0.027]);

	return {
		body: bake(body, [-0.11, -0.01, -0.14], [0.16, 0.27, 0.13], 0.0046),
		bib: bake(patch(body, bib), [-0.04, 0.08, 0.02], [0.04, 0.23, 0.12], 0.0026),
		socks: bake(
			patch(body, (left, lift, depth) => Math.max(lift - 0.03, 0.035 - depth, Math.abs(left) - 0.05)),
			[-0.055, -0.01, 0.028],
			[0.055, 0.04, 0.112],
			0.003,
		),
		head: bake(head, [-0.09, -0.06, -0.07], [0.09, 0.106, 0.075], 0.0036),
		mask: bake(patch(head, mask), [-0.035, -0.05, 0.02], [0.035, -0.005, 0.07], 0.0024),
	};
};
let baked: ReturnType<typeof sculptKitty> | undefined;

/** 방의 고양이와 엔딩의 큰 고양이가 같은 조각을 나눠 쓴다. */
export const buildKitty = () => {
	baked ??= sculptKitty();

	const root = new Group();
	const face = new Group();
	const fur = ink('#2f2760', { gloss: 0.3 });
	const white = ink('#f4ead6', { gloss: 0.2 });
	const dark = ink('#0b0820');
	const pink = ink('#ff2d78', { glow: 0.7 });
	const whisker = ink('#f4ead6', { glow: 1 });
	const inner = new Mesh(new TorusGeometry(0.0375, 0.0055, 10, 40).rotateX(Math.PI / 2 + 0.22), pink);
	const bell = new Mesh(new SphereGeometry(0.0115, 18, 14), ink('#ffd23f', { glow: 0.35 }));

	inner.position.set(0, 0.214, 0.018);
	bell.position.set(0, 0.197, 0.06);
	root.add(new Mesh(baked.body, fur), new Mesh(baked.bib, white), new Mesh(baked.socks, white), inner, bell);
	face.position.set(0, 0.27, 0.03);
	face.add(new Mesh(baked.head, fur), new Mesh(baked.mask, white));

	const eyes = SIDES.map((side) => {
		const ball = buildEye(side);
		const ear = new Mesh(new SphereGeometry(0.012, 14, 10), pink);
		const lip = new Mesh(new TorusGeometry(0.0072, 0.0011, 6, 16, Math.PI * 0.85), dark);

		ear.position.set(side * 0.0415, 0.056, -0.0085);
		ear.rotation.z = side * -0.3;
		ear.scale.set(0.72, 1.7, 0.3);
		lip.position.set(side * 0.0072, -0.0185, 0.0592);
		lip.rotation.set(0.25, side * 0.3, Math.PI + 0.2);
		face.add(ball, ear, lip);
		[-0.16, 0.02, 0.2].forEach((tilt) => {
			const hairline = new Mesh(new CapsuleGeometry(0.0008, 0.056, 3, 6).rotateZ(Math.PI / 2), whisker);

			hairline.position.set(side * 0.052, -0.02 + tilt * 0.03, 0.045);
			hairline.rotation.set(0, side * 0.35, side * tilt);
			face.add(hairline);
		});

		return ball;
	});

	const nose = new Mesh(new SphereGeometry(0.0064, 14, 12), pink);

	nose.position.set(0, -0.0105, 0.0592);
	nose.scale.set(1.1, 0.72, 0.8);
	face.add(nose);
	root.add(face);

	return { root, face, eyes };
};
