import {
	Bone,
	CapsuleGeometry,
	CircleGeometry,
	Group,
	Mesh,
	Skeleton,
	SkinnedMesh,
	TorusGeometry,
	Vector3,
} from 'three';
import type { BufferGeometry, ShaderMaterial, Texture } from 'three';
import { crop, dial, ink } from '@/utils/film/ink';
import { chance, clamp01, mix, smooth } from '@/utils/film/math';
import { bake, capsule, egg, melt, weigh } from '@/utils/film/sculpt';
import type { Field, Spot } from '@/utils/film/sculpt';

/**
 * 후드를 뒤집어쓴 청년. 책상 앞에 앉아 -z(모니터)를 본다. 단위는 미터다.
 * 후드와 두 소매가 한 덩어리, 손 하나가 손가락까지 한 덩어리다. 팔꿈치와 손마디는 뼈로 구부려서 이음매가 없다.
 */

const SIDES = [-1, 1] as const;
const elbowOf = (side: number): Spot => [side * 0.285, 0.8, -0.14];
/** 팔꿈치에서 손목까지. */
const reachOf = (side: number): Spot => [side * -0.15, 0.005, -0.23];
const plus = (one: Spot, two: Spot, times = 1): Spot => [
	one[0] + two[0] * times,
	one[1] + two[1] * times,
	one[2] + two[2] * times,
];

const hoodieField = (): Field => {
	const outer = egg([0, 1.265, -0.075], [0.132, 0.158, 0.16]);
	const peak = egg([0, 1.345, 0.02], [0.075, 0.07, 0.09]);
	const inner = egg([0, 1.24, -0.17], [0.098, 0.134, 0.2]);
	const chest = egg([0, 0.92, 0.02], [0.215, 0.2, 0.145]);
	const belly = egg([0, 0.66, 0.06], [0.19, 0.21, 0.15]);
	const yoke = capsule([-0.185, 1.03, 0], [0.185, 1.03, 0], 0.078);
	const collar = egg([0, 1.1, -0.05], [0.13, 0.055, 0.12]);
	const arms = SIDES.map((side) => {
		const elbow = elbowOf(side);
		const wrist = plus(elbow, reachOf(side));

		return {
			upper: capsule([side * 0.2, 1.02, 0], elbow, 0.077, 0.063),
			lower: capsule(elbow, wrist, 0.062, 0.043),
			cuff: capsule(plus(elbow, reachOf(side), 0.97), plus(elbow, reachOf(side), 1.06), 0.047),
		};
	});

	return (left, lift, depth) => {
		let hood = melt(outer(left, lift, depth), peak(left, lift, depth), 0.08);

		hood = melt(hood, collar(left, lift, depth), 0.06);

		let body = melt(chest(left, lift, depth), belly(left, lift, depth), 0.1);

		body = melt(body, yoke(left, lift, depth), 0.09);
		arms.forEach(({ upper, lower, cuff }) => {
			const sleeve = melt(upper(left, lift, depth), lower(left, lift, depth), 0.035);

			body = melt(body, melt(sleeve, cuff(left, lift, depth), 0.006), 0.035);
		});

		// 굵고 큰 주름. 겨드랑이와 허리, 팔꿈치로 몰린다.
		const crease =
			Math.sin(lift * 46 + Math.abs(left) * 30 + depth * 22) * 0.0048 * smooth(clamp01((1.02 - lift) * 5)) +
			Math.sin(lift * 70 - depth * 50) * 0.003 * smooth(clamp01((lift - 1.08) * 8));

		// 얼굴이 들어갈 자리를 파낸다.
		return Math.max(melt(body, hood, 0.055) + crease, -inner(left, lift, depth));
	};
};

const headField = (): Field => {
	const skull = egg([0, 1.255, -0.13], [0.073, 0.1, 0.092]);
	const cheeks = egg([0, 1.205, -0.165], [0.052, 0.06, 0.06]);
	const chin = egg([0, 1.152, -0.192], [0.027, 0.022, 0.026]);
	const nose = capsule([0, 1.245, -0.222], [0, 1.21, -0.2485], 0.0065, 0.0118);
	const lipUp = capsule([-0.015, 1.183, -0.222], [0.015, 1.183, -0.222], 0.0055);
	const lipLow = capsule([-0.011, 1.173, -0.22], [0.011, 1.173, -0.22], 0.0065);
	const neck = capsule([0, 1.16, -0.1], [0, 1.03, -0.02], 0.045, 0.055);

	return (left, lift, depth) => {
		let face = melt(skull(left, lift, depth), cheeks(left, lift, depth), 0.035);

		face = melt(face, chin(left, lift, depth), 0.035);
		face = melt(face, nose(left, lift, depth), 0.012);
		face = melt(face, lipUp(left, lift, depth), 0.006);
		face = melt(face, lipLow(left, lift, depth), 0.006);

		return melt(face, neck(left, lift, depth), 0.03);
	};
};

/** 후드 밑으로 쏟아진 앞머리. 정수리 한 덩어리에서 끝이 가는 갈래가 한쪽으로 쓸려 내려온다. */
const hairField = (): Field => {
	const crown = egg([0, 1.285, -0.118], [0.084, 0.09, 0.104]);
	const locks = [
		[-0.062, -0.076, 1.246, -0.196],
		[-0.045, -0.052, 1.262, -0.226],
		[-0.022, -0.036, 1.272, -0.236],
		[0.002, -0.012, 1.262, -0.24],
		[0.024, 0.012, 1.28, -0.238],
		[0.044, 0.044, 1.264, -0.229],
		[0.062, 0.074, 1.25, -0.2],
	].map(([root = 0, left = 0, lift = 0, depth = 0]) =>
		capsule([root, 1.36 - root * root * 9, -0.178], [left, lift, depth], 0.021, 0.0022),
	);

	return (left, lift, depth) =>
		locks.reduce(
			(sum, lock) => melt(sum, lock(left, lift, depth), 0.006),
			Math.max(crown(left, lift, depth), 1.318 - lift),
		);
};

/** 손가락 넷. 엄지 쪽부터 [뿌리 x, 벌어진 각도, 마디 셋의 길이]. 왼손 기준이 아니라 엄지 쪽이 음수다. */
const FINGERS = [
	{ root: -0.0315, fan: 0.15, bones: [0.037, 0.026, 0.02] },
	{ root: -0.0108, fan: 0.05, bones: [0.042, 0.029, 0.021] },
	{ root: 0.0102, fan: -0.05, bones: [0.039, 0.028, 0.021] },
	{ root: 0.0305, fan: -0.17, bones: [0.03, 0.021, 0.018] },
] as const;
const KNUCKLE = { lift: 0.004, depth: -0.084 } as const;

/** 손목이 원점이고 손가락은 -z로 뻗은 손. `side`는 엄지가 안쪽에 오게 한다. */
const layHand = (side: number) => {
	const fingers = FINGERS.map(({ root, fan, bones }) => ({
		bones,
		fan: fan * side,
		base: [root * side, KNUCKLE.lift, KNUCKLE.depth] as Spot,
		way: [-Math.sin(fan * side), 0, -Math.cos(fan * side)] as Spot,
	}));
	const rays = fingers.map(({ base, way, bones }) =>
		capsule(plus(base, way, -0.02), plus(base, way, bones[0] + bones[1] + bones[2]), 0.0098, 0.0072),
	);
	const knobs = fingers.flatMap(({ base, way, bones }) =>
		[0, bones[0]].map((along) => egg(plus(base, way, along), [0.0098, 0.0102, 0.0098])),
	);
	const palm = egg([0, 0.002, -0.046], [0.042, 0.0165, 0.052]);
	const wrist = capsule([0, 0, 0.05], [0, 0, -0.02], 0.025, 0.027);
	const ball = capsule([-side * 0.02, -0.003, -0.018], [-side * 0.045, -0.008, -0.052], 0.0165, 0.0118);
	const thumb = capsule([-side * 0.045, -0.008, -0.052], [-side * 0.053, -0.013, -0.084], 0.0118, 0.0086);

	const field: Field = (left, lift, depth) => {
		const ray = Math.min(...rays.map((part) => part(left, lift, depth)));
		const knob = Math.min(...knobs.map((part) => part(left, lift, depth)));
		const back = melt(palm(left, lift, depth), wrist(left, lift, depth), 0.022);
		const pinch = melt(ball(left, lift, depth), thumb(left, lift, depth), 0.006);

		return melt(melt(back, pinch, 0.014), melt(ray, knob, 0.004), 0.009);
	};

	/** 0번은 손목, 그다음부터 손가락마다 마디 뼈 셋. 마디 앞뒤로 조금씩 섞어 살이 접히듯 구부린다. */
	const pick = ([left, , depth]: Spot) => {
		const near = fingers
			.map(({ base, way }, index) => {
				const along = (left - base[0]) * way[0] + (depth - base[2]) * way[2];

				return { index, along, aside: Math.abs(left - base[0] - way[0] * along) };
			})
			.reduce((best, one) => (one.aside < best.aside ? one : best));
		const [first, second] = fingers[near.index]?.bones ?? [0, 0];
		const bend = (at: number, soft: number) => smooth(clamp01((near.along - at + soft) / (soft * 2)));
		const own = bend(0, 0.013) * (1 - smooth(clamp01((near.aside - 0.011) / 0.008)));
		const middle = bend(first, 0.009);
		const tip = bend(first + second, 0.008);
		const bone = 1 + near.index * 3;

		return [
			[0, 1 - own],
			[bone, own * (1 - middle)],
			[bone + 1, own * middle * (1 - tip)],
			[bone + 2, own * middle * tip],
		] as const;
	};

	return { fingers, geometry: weigh(bake(field, [-0.085, -0.04, -0.19], [0.085, 0.04, 0.085], 0.003), pick) };
};

/** 뼈를 심은 메시. 첫 뼈부터 차례로 번호가 된다. */
const rig = (geometry: BufferGeometry, material: ShaderMaterial, roots: Bone[], bones: Bone[]) => {
	const mesh = new SkinnedMesh(geometry, material);

	mesh.frustumCulled = false;
	mesh.add(...roots);
	mesh.updateMatrixWorld(true);
	mesh.bind(new Skeleton(bones));

	return mesh;
};

/** 손가락 하나가 자판을 내리치는 정도. 손가락마다 박자가 달라 열 손가락이 쉬지 않고 엇갈린다. */
const strike = (time: number, finger: number, fury: number) => {
	const beat = time * (9 + fury * 5) + finger * 0.37;
	const now = chance(Math.floor(beat) * 13 + finger * 7) < 0.5 ? 1 : 0;

	return now * Math.sin((beat - Math.floor(beat)) * Math.PI);
};

/** 두 점을 잇는 굵은 펜 선. */
const drawn = (from: Spot, to: Spot, thick: number, material: ShaderMaterial) => {
	const start = new Vector3(...from);
	const way = new Vector3(...to).sub(start);
	const line = new Mesh(new CapsuleGeometry(thick, way.length(), 4, 10), material);

	line.position.copy(start).addScaledVector(way, 0.5);
	line.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way.normalize());

	return line;
};

/** 머리. 눈 대신 안경에 흐르는 코드가 비친다. 표정은 눈썹과 입이 맡는다. */
const buildHead = (lens: ShaderMaterial) => {
	const head = new Group();
	const skin = ink('#f2b48c');
	const hair = ink('#1c1838', { gloss: 0.16 });
	const metal = ink('#f6ecd6', { glow: 0.5 });

	head.add(
		new Mesh(bake(headField(), [-0.1, 1, -0.28], [0.1, 1.38, 0.03], 0.0062), skin),
		new Mesh(bake(hairField(), [-0.11, 1.22, -0.26], [0.11, 1.4, 0], 0.0045), hair),
		drawn([-0.017, 1.1775, -0.2275], [0.018, 1.18, -0.2265], 0.0021, hair),
		drawn([-0.009, 1.25, -0.2395], [0.009, 1.25, -0.2395], 0.0026, metal),
	);
	SIDES.forEach((side) => {
		const ring = new Mesh(new TorusGeometry(0.0295, 0.003, 8, 36), metal);
		const glass = new Mesh(new CircleGeometry(0.0288, 36), lens);

		ring.position.set(side * 0.0375, 1.246, -0.238);
		glass.position.set(side * 0.0375, 1.246, -0.2385);
		glass.rotation.y = Math.PI;
		head.add(
			ring,
			glass,
			drawn([side * 0.016, 1.281, -0.2315], [side * 0.06, 1.293, -0.214], 0.0048, hair),
			drawn([side * 0.067, 1.25, -0.236], [side * 0.073, 1.25, -0.15], 0.0025, metal),
		);
	});

	return head;
};

export const buildCoder = (code: Texture) => {
	const skin = ink('#f2b48c');
	const cord = ink('#ff2d6f', { glow: 0.65 });
	const lens = ink('#bff6ff', { glow: 1, map: code });
	const torso = new Bone();
	const elbows = SIDES.map((side) => {
		const elbow = new Bone();

		elbow.position.set(...elbowOf(side));

		return elbow;
	});
	const forearms = SIDES.map((side) => {
		const elbow = elbowOf(side);
		const reach = reachOf(side);
		const long = Math.hypot(...reach);
		const near = capsule(elbow, plus(elbow, reach), 0);

		// 팔꿈치를 지나며 천천히 아래팔 뼈로 넘어간다. 옆구리는 따라가지 않는다.
		return ([left, lift, depth]: Spot) => {
			const along =
				((left - elbow[0]) * reach[0] + (lift - elbow[1]) * reach[1] + (depth - elbow[2]) * reach[2]) / long;

			return (
				smooth(clamp01((along + 0.045) / 0.11)) *
				(1 - smooth(clamp01((near(left, lift, depth) - 0.07) / 0.035)))
			);
		};
	});
	const cloth = weigh(bake(hoodieField(), [-0.4, 0.42, -0.45], [0.4, 1.46, 0.26], 0.0125), (spot) => {
		const [one = 0, two = 0] = forearms.map((share) => share(spot));

		return [
			[0, 1 - one - two],
			[1, one],
			[2, two],
		];
	});
	const root = rig(cloth, ink('#2b3a8f'), [torso, ...elbows], [torso, ...elbows]);
	const head = buildHead(lens);

	const cords = SIDES.map((side) => {
		const string = new Group();

		string.position.set(side * 0.05, 1.085, -0.155);
		string.add(drawn([0, 0, 0], [0, -0.155, 0], 0.0045, cord));

		return string;
	});

	torso.add(head, ...cords);

	const hands = SIDES.map((side, which) => {
		const { fingers, geometry } = layHand(side);
		const palm = new Bone();
		const joints = fingers.map(({ base, fan, bones }) => {
			const chain = [new Bone(), new Bone(), new Bone()] as const;

			chain[0].position.set(...base);
			chain[0].rotation.y = fan;
			chain[1].position.z = -bones[0];
			chain[2].position.z = -bones[1];
			palm.add(chain[0]);
			chain[0].add(chain[1]);
			chain[1].add(chain[2]);

			return chain;
		});
		const hand = rig(geometry, skin, [palm], [palm, ...joints.flat()]);

		hand.position.set(...plus([0, 0, 0], reachOf(side), 1.13));
		elbows[which]?.add(hand);

		return { side, hand, joints };
	});

	/** `fury`는 0(멈춤)~1(미친 듯이), `look`은 0(모니터)~1(고개를 든다), `raise`는 왼손과 오른손을 치켜든 정도. */
	const pose = (time: number, fury: number, look: number, raise: readonly [number, number]) => {
		const shake = Math.sin(time * 31) * 0.004 * fury;
		const sway = Math.sin(time * 1.3) * 0.02;

		torso.position.set(shake * 0.6, Math.abs(Math.sin(time * 17)) * 0.004 * fury, 0);
		torso.rotation.set(mix(0.03, -0.05, look) + shake, sway * 0.5, sway * 0.4 + shake);
		head.rotation.z = Math.sin(time * 2.1) * 0.01;
		cords.forEach((string, index) => {
			string.rotation.set(
				0.2 + Math.sin(time * 15 + index) * 0.12 * fury,
				0,
				Math.sin(time * 11 + index * 2) * 0.16 * fury,
			);
		});
		hands.forEach(({ side, hand, joints }, which) => {
			const travel = Math.sin(time * 7.3 + which * 2) * 0.6 + Math.sin(time * 12.1 + which) * 0.4;
			const lifted = raise[which] ?? 0;

			elbows[which]?.rotation.set(
				Math.abs(Math.sin(time * 13 + which * 1.6)) * 0.05 * fury + lifted * 0.6,
				travel * 0.09 * fury,
				0,
			);
			hand.rotation.set(
				0.1 + Math.sin(time * 19 + which) * 0.1 * fury - lifted * 0.25,
				side * 0.16 - travel * 0.12 * fury,
				side * -0.08,
			);
			joints.forEach(([knuckle, middle, tip], index) => {
				const hit = strike(time, index + which * 4, fury) * fury;

				knuckle.rotation.x = 0.34 - hit * 0.6 - (1 - fury) * 0.1;
				middle.rotation.x = -0.6 + hit * 0.12;
				tip.rotation.x = -0.36 + hit * 0.1;
			});
		});
	};

	/** 안경에 비친 빛(0~1)과, 흘러간 코드의 양(0~1). */
	const shine = (amount: number, flow: number) => {
		dial(lens, 'uGlow', amount);
		crop(lens, 0.02, 1 - flow, 0.5, 0.16);
	};

	return { root, pose, shine };
};
