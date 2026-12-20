import { CapsuleGeometry, ConeGeometry, Group, Mesh, SphereGeometry } from 'three';
import { ink } from '@/utils/film/ink';
import { bake, capsule, egg, melt } from '@/utils/film/sculpt';
import type { Field } from '@/utils/film/sculpt';

/** 고양이. 앞(+z)을 보고 앉는다. 청년이 무엇을 하든 지켜보는 관객이다. */
export const buildKitty = () => {
	const root = new Group();
	const face = new Group();
	const fur = ink('#2f2760', { gloss: 0.3 });
	const iris = ink('#ffe14d', { glow: 1 });
	const slit = ink('#0b0820', { glow: 1 });
	const whisker = ink('#f4ead6', { glow: 1 });
	const lump = egg([0, 0.065, -0.03], [0.07, 0.066, 0.085]);
	const parts = [
		egg([0, 0.15, 0.012], [0.05, 0.105, 0.052]),
		egg([0, 0.2, 0.022], [0.044, 0.055, 0.044]),
		egg([-0.056, 0.052, 0.002], [0.034, 0.052, 0.058]),
		egg([0.056, 0.052, 0.002], [0.034, 0.052, 0.058]),
		capsule([-0.026, 0.15, 0.045], [-0.025, 0.014, 0.07], 0.017, 0.0145),
		capsule([0.026, 0.15, 0.045], [0.025, 0.014, 0.07], 0.017, 0.0145),
		capsule([-0.025, 0.012, 0.072], [-0.026, 0.011, 0.09], 0.0145),
		capsule([0.025, 0.012, 0.072], [0.026, 0.011, 0.09], 0.0145),
		capsule([0.06, 0.015, -0.07], [0.135, 0.015, -0.01], 0.016, 0.014),
		capsule([0.135, 0.015, -0.01], [0.115, 0.018, 0.085], 0.014, 0.01),
	];
	const body: Field = (left, lift, depth) =>
		parts.reduce((sum, part) => melt(sum, part(left, lift, depth), 0.013), lump(left, lift, depth));
	const round = egg([0, 0, 0], [0.067, 0.055, 0.054]);
	const muzzle = egg([0, -0.016, 0.042], [0.026, 0.018, 0.02]);
	const front: Field = (left, lift, depth) => melt(round(left, lift, depth), muzzle(left, lift, depth), 0.015);

	root.add(new Mesh(bake(body, [-0.11, -0.01, -0.13], [0.17, 0.28, 0.12], 0.0055), fur));
	face.position.set(0, 0.285, 0.03);
	face.add(new Mesh(bake(front, [-0.085, -0.07, -0.07], [0.085, 0.07, 0.08], 0.005), fur));

	const eyes = [-1, 1].map((side) => {
		const ear = new Mesh(new ConeGeometry(0.027, 0.062, 4), fur);
		const ball = new Group();
		const line = new Mesh(new SphereGeometry(0.0125, 12, 10), slit);

		ear.position.set(side * 0.04, 0.062, -0.004);
		ear.rotation.set(0, Math.PI / 4, side * -0.2);
		ball.position.set(side * 0.0265, 0.006, 0.0435);
		line.position.z = 0.005;
		line.scale.set(0.3, 0.85, 0.8);
		ball.add(new Mesh(new SphereGeometry(0.0145, 16, 12), iris), line);
		face.add(ear, ball);
		[-0.1, 0.12].forEach((tilt) => {
			const hairline = new Mesh(new CapsuleGeometry(0.0009, 0.05, 3, 6).rotateZ(Math.PI / 2), whisker);

			hairline.position.set(side * 0.05, -0.02, 0.05);
			hairline.rotation.set(0, side * 0.35, side * tilt);
			face.add(hairline);
		});

		return ball;
	});

	const nose = new Mesh(new SphereGeometry(0.0055, 12, 10), ink('#ff2d78', { glow: 0.7 }));

	nose.position.set(0, -0.008, 0.061);
	nose.scale.y = 0.7;
	face.add(nose);
	root.add(face);

	return { root, face, eyes };
};
