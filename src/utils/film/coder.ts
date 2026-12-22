import {
	Bone,
	BufferGeometry,
	CapsuleGeometry,
	CatmullRomCurve3,
	CircleGeometry,
	Float32BufferAttribute,
	Group,
	Mesh,
	Quaternion,
	Skeleton,
	SkinnedMesh,
	SphereGeometry,
	TorusGeometry,
	TubeGeometry,
	Vector3,
} from 'three';
import type { Object3D, ShaderMaterial, Texture } from 'three';
import type { Act, Mouth } from '@/utils/film/acting';
import { crop, dial, ink } from '@/utils/film/ink';
import { chance, clamp01, mix, smooth } from '@/utils/film/math';
import { bake, capsule, carve, egg, melt, weigh } from '@/utils/film/sculpt';
import type { Field, Spot } from '@/utils/film/sculpt';
import { ribbed, turned } from '@/utils/film/shapes';

/**
 * 후드를 뒤집어쓴 청년. 책상 앞에 앉아 -z(모니터)를 본다. 단위는 미터다.
 * 몸통과 두 소매가 한 덩어리, 손 하나가 손가락까지 한 덩어리다. 팔꿈치와 손마디는 뼈로 구부려서 이음매가 없다.
 * 두건은 속이 빈 천이라 따로 굽는다. 얼굴과 천 사이에 어두운 틈이 있어야 가면처럼 보이지 않는다.
 */

const SIDES = [-1, 1] as const;
const elbowOf = (side: number): Spot => [side * 0.285, 0.8, -0.14];
/** 팔꿈치에서 손목까지. */
const reachOf = (side: number): Spot => [side * -0.15, 0.005, -0.23];
/** 앉은 허리의 높이와, 왼손이 자판을 떠나 닿는 손목 자리. */
const HIP = 0.52;
const AT_GLASSES: Spot = [-0.105, 1.05, -0.285];
const AT_CHIN: Spot = [-0.06, 1.03, -0.265];
const plus = (one: Spot, two: Spot, times = 1): Spot => [
	one[0] + two[0] * times,
	one[1] + two[1] * times,
	one[2] + two[2] * times,
];

/** 둘 다 만족하는 자리. 모서리를 `soft`만큼 굴린다. */
const both = (one: number, two: number, soft: number) => carve(one, -two, soft);
/** 천이 접힌 주름. 골은 좁고 등성이는 넓다. */
const fold = (phase: number) => (1 - Math.abs(Math.sin(phase))) ** 2;

const hoodieField = (): Field => {
	const chest = egg([0, 0.92, 0.02], [0.215, 0.2, 0.145]);
	const belly = egg([0, 0.675, 0.055], [0.186, 0.195, 0.152]);
	const yoke = capsule([-0.182, 1.03, 0], [0.182, 1.03, 0], 0.076);
	const arms = SIDES.map((side) => {
		const elbow = elbowOf(side);
		const wrist = plus(elbow, reachOf(side));

		return {
			elbow,
			wrist,
			upper: capsule([side * 0.2, 1.02, 0], elbow, 0.077, 0.063),
			lower: capsule(elbow, wrist, 0.062, 0.043),
			cuff: capsule(plus(elbow, reachOf(side), 0.97), plus(elbow, reachOf(side), 1.06), 0.038),
		};
	});

	return (left, lift, depth) => {
		const aside = Math.abs(left);
		let body = melt(chest(left, lift, depth), belly(left, lift, depth), 0.1);

		body = melt(body, yoke(left, lift, depth), 0.09);
		// 배에 붙은 캥거루 주머니. 양옆 입구가 비스듬하다.
		const pouch = Math.max(
			Math.abs(lift - 0.655) - 0.075,
			aside - mix(0.128, 0.085, clamp01((lift - 0.61) / 0.12)),
			depth + 0.03,
		);

		body -= 0.0075 * smooth(clamp01(-pouch / 0.006));
		let folds = 0;

		arms.forEach(({ elbow, wrist, upper, lower, cuff }) => {
			const sleeve = melt(upper(left, lift, depth), lower(left, lift, depth), 0.035);

			body = melt(body, melt(sleeve, cuff(left, lift, depth), 0.006), 0.035);

			// 굽힌 팔꿈치 둘레와, 걷어 올린 소매 끝에 천이 겹겹이 눌린다.
			const bend = Math.hypot(left - elbow[0], lift - elbow[1], depth - elbow[2]);
			const bunch = Math.hypot(left - wrist[0], lift - wrist[1], depth - wrist[2]);

			folds += fold(bend * 46 + left * 13 + depth * 9) * 0.0125 * smooth(clamp01(1.5 - bend / 0.1));
			folds += fold(bunch * 52 + lift * 24) * 0.0085 * smooth(clamp01(1.6 - bunch / 0.08));
		});

		// 겨드랑이에서 가슴으로 부채처럼 당겨지고, 밑단 위에는 남는 천이 고인다.
		const pit = Math.hypot(aside - 0.2, lift - 0.93);

		folds +=
			fold(Math.atan2(lift - 0.93, 0.2 - aside) * 4.5 + depth * 9) *
			Math.min(0.013, pit * 0.09) *
			smooth(clamp01(1.7 - pit / 0.11));
		folds +=
			fold(lift * 54 + Math.sin(left * 15 + depth * 11) * 1.3) * 0.011 * smooth(clamp01((0.635 - lift) * 14));

		// 주머니 위는 천이 겹쳐 판판하다.
		return (
			body +
			fold(lift * 25 + aside * 17 + depth * 13 + Math.sin(left * 21 + depth * 9) * 0.7) *
				0.007 *
				smooth(clamp01((1.03 - lift) * 5)) *
				(1 - 0.8 * smooth(clamp01(-pouch / 0.02 + 0.5))) +
			folds * (1 - 0.6 * smooth(clamp01(-pouch / 0.02 + 0.5)))
		);
	};
};

/** 두건 천의 바깥 면. 목덜미에 남는 천이 고이고 정수리 뒤가 뾰족하다. */
const hoodSkin = (): Field => {
	const crown = egg([0, 1.264, -0.08], [0.123, 0.152, 0.158]);
	const peak = egg([0, 1.352, 0.035], [0.055, 0.052, 0.068]);
	const nape = egg([0, 1.145, 0.012], [0.128, 0.075, 0.092]);
	const collar = egg([0, 1.092, -0.05], [0.128, 0.05, 0.118]);

	return (left, lift, depth) => {
		const aside = Math.abs(left);
		const upper = melt(crown(left, lift, depth), peak(left, lift, depth), 0.085);
		const lower = melt(nape(left, lift, depth), collar(left, lift, depth), 0.05);

		// 턱 밑에서 뒤통수로 뻗는 주름.
		return (
			melt(upper, lower, 0.045) +
			fold(lift * 27 - depth * 21 + aside * 7) * 0.0065 * smooth(clamp01((1.27 - lift) * 7)) +
			fold(aside * 24 + depth * 9 + lift * 6) * 0.003 * smooth(clamp01((depth + 0.12) * 9))
		);
	};
};

/** 얼굴이 나오는 구멍. 안쪽이 음수다. 이마에서는 앞으로 나오고 볼에서는 물러나며, 쇄골 앞에서 V로 모여 목이 드러난다. */
const hoodHole: Field = (left, lift, depth) =>
	both(
		depth -
			mix(-0.142, -0.196, smooth(clamp01((lift - 1.21) / 0.16))) -
			0.066 * smooth(clamp01((1.195 - lift) / 0.08)),
		(1.036 + Math.sqrt(left * left + 0.0004) * 1.5 - lift) * 0.55,
		0.03,
	);

const hoodField = (): Field => {
	const skin = hoodSkin();

	return (left, lift, depth) => {
		const near = skin(left, lift, depth);
		const hole = hoodHole(left, lift, depth);

		// 얇은 천에, 구멍 둘레만 한 번 접어 박은 단을 두른다.
		return Math.min(
			Math.max(Math.abs(near + 0.006) - 0.006, -hole),
			both(Math.max(Math.abs(near + 0.0062) - 0.0122, hole - 0.024), -hole, 0.007),
		);
	};
};

/** 두건의 안감. 속을 메우지 않고 얇게 대야 얼굴 둘레로 깊이가 보인다. */
const liningField = (): Field => {
	const skin = hoodSkin();

	return (left, lift, depth) => {
		const near = skin(left, lift, depth);

		return Math.max(near + 0.0115, -near - 0.0225, 0.014 - hoodHole(left, lift, depth));
	};
};

/** 앞에서 곧장 들어가 천에 닿는 깊이. 끈처럼 겉에 붙는 것을 놓을 때 쓴다. */
const frontOf = (field: Field, left: number, lift: number) => {
	let depth = -0.4;

	for (let i = 0; i < 60 && field(left, lift, depth) > 0.0005; i += 1) {
		depth += field(left, lift, depth) * 0.6;
	}

	return depth;
};

const headField = (): Field => {
	const skull = egg([0, 1.258, -0.128], [0.073, 0.1, 0.091]);
	const neck = capsule([0, 1.16, -0.1], [0, 1.03, -0.02], 0.045, 0.055);
	// [덩어리, 녹이는 정도]. 광대, 턱선, 눈두덩은 넓게 잇고 코와 입은 또렷하게 남긴다.
	const bones: readonly (readonly [Field, number])[] = [
		[egg([0, 1.2, -0.16], [0.047, 0.055, 0.056]), 0.03],
		...SIDES.flatMap((side): (readonly [Field, number])[] => [
			[egg([side * 0.045, 1.221, -0.174], [0.021, 0.014, 0.025]), 0.018],
			[capsule([side * 0.052, 1.203, -0.115], [side * 0.0165, 1.15, -0.187], 0.0165, 0.013), 0.018],
			[capsule([side * 0.012, 1.274, -0.216], [side * 0.052, 1.277, -0.192], 0.0095, 0.009), 0.016],
		]),
		[egg([0, 1.15, -0.196], [0.0205, 0.0155, 0.017]), 0.016],
	];
	const sockets = SIDES.map((side) => egg([side * 0.034, 1.247, -0.234], [0.023, 0.0135, 0.019]));
	// 광대 밑으로 꺼진 볼. 이것이 없으면 뺨이 한 장의 판으로 보인다.
	const hollows = SIDES.map((side) => egg([side * 0.069, 1.18, -0.184], [0.009, 0.017, 0.022]));
	const features: readonly (readonly [Field, number])[] = [
		[capsule([0, 1.262, -0.216], [0, 1.22, -0.2435], 0.0062, 0.0082), 0.009],
		[egg([0, 1.2145, -0.2455], [0.0092, 0.0084, 0.0095]), 0.008],
		...SIDES.map((side) => [egg([side * 0.0092, 1.2115, -0.2305], [0.0062, 0.0054, 0.0095]), 0.009] as const),
		// 윗입술은 가운데가 살짝 파인 두 덩어리, 아랫입술은 도톰한 한 덩어리다.
		...SIDES.map((side) => [egg([side * 0.0075, 1.1855, -0.2125], [0.0125, 0.0046, 0.0105]), 0.006] as const),
		[egg([0, 1.1735, -0.2115], [0.0135, 0.0062, 0.0118]), 0.006],
	];

	return (left, lift, depth) => {
		let face = skull(left, lift, depth);

		bones.forEach(([part, soft]) => {
			face = melt(face, part(left, lift, depth), soft);
		});
		sockets.forEach((part) => {
			face = carve(face, part(left, lift, depth), 0.012);
		});
		hollows.forEach((part) => {
			face = carve(face, part(left, lift, depth), 0.022);
		});
		features.forEach(([part, soft]) => {
			face = melt(face, part(left, lift, depth), soft);
		});

		return melt(face, neck(left, lift, depth), 0.02);
	};
};

/** 두개골을 감싼 면 위의 점. `turn`은 정면이 0인 방위각, `out`은 두피에서 뜬 거리다. */
const scalp = (turn: number, lift: number, out: number): Spot => {
	const round = Math.sqrt(Math.max(0, 1 - ((lift - 1.258) / 0.116) ** 2));

	return [Math.sin(turn) * (0.0735 * round + out), lift, -0.128 - Math.cos(turn) * (0.091 * round + out)];
};

/** 후드 밑으로 흘러내린 앞머리. 가르마에서 갈라진 다발이 이마를 따라 눕고 끝이 뾰족하다. */
const hairField = (): Field => {
	const crown = egg([0, 1.278, -0.112], [0.0835, 0.094, 0.103]);
	const sides = egg([0, 1.252, -0.1], [0.084, 0.1, 0.092]);
	// [뿌리 방위각, 끝 방위각, 끝 높이, 굵기, 두피에서 뜬 거리]. 짧은 다발과 긴 다발을 섞는다.
	const locks = [
		[-1.45, -1.5, 1.185, 0.011, 0.004],
		[-1.2, -1.28, 1.212, 0.0135, 0.006],
		[-0.95, -1.08, 1.238, 0.014, 0.008],
		[-0.72, -0.9, 1.268, 0.0145, 0.011],
		[-0.5, -0.7, 1.292, 0.013, 0.013],
		[-0.3, -0.5, 1.299, 0.013, 0.016],
		[-0.12, -0.26, 1.293, 0.0125, 0.014],
		[0.04, -0.03, 1.266, 0.0125, 0.016],
		[0.12, 0.22, 1.288, 0.013, 0.015],
		[0.26, 0.46, 1.3, 0.013, 0.016],
		[0.46, 0.7, 1.289, 0.013, 0.012],
		[0.7, 0.92, 1.262, 0.0145, 0.01],
		[0.95, 1.1, 1.234, 0.014, 0.007],
		[1.2, 1.3, 1.208, 0.013, 0.005],
		[1.45, 1.5, 1.182, 0.011, 0.004],
	].map(([root = 0, tip = 0, low = 0, thick = 0, out = 0]) => {
		const at = (share: number) =>
			scalp(mix(root, tip, share ** 1.4), mix(1.366, low, share), out * Math.sin(share * 2.4));
		const [one, two, three, four] = [at(0), at(0.36), at(0.7), at(1)];

		return [
			capsule(one, two, thick * 0.9, thick),
			capsule(two, three, thick, thick * 0.72),
			capsule(three, four, thick * 0.72, 0.0012),
		] as const;
	});

	return (left, lift, depth) =>
		locks.reduce(
			(sum, [root, middle, tip]) =>
				melt(
					sum,
					melt(
						melt(root(left, lift, depth), middle(left, lift, depth), 0.005),
						tip(left, lift, depth),
						0.004,
					),
					0.0022,
				),
			// 정수리와, 후드 속으로 이어지는 옆머리.
			Math.min(
				Math.max(crown(left, lift, depth), 1.318 - lift, depth + 0.06),
				Math.max(sides(left, lift, depth), 1.206 - lift, -0.142 - depth, depth + 0.06),
			),
		);
};

/** 손가락 넷. 엄지 쪽부터 [뿌리 x, 벌어진 각도, 마디 셋의 길이]. 왼손 기준이 아니라 엄지 쪽이 음수다. */
const FINGERS = [
	{ root: -0.0315, fan: 0.15, bones: [0.034, 0.024, 0.019] },
	{ root: -0.0108, fan: 0.05, bones: [0.038, 0.027, 0.02] },
	{ root: 0.0102, fan: -0.05, bones: [0.035, 0.026, 0.02] },
	{ root: 0.0305, fan: -0.17, bones: [0.027, 0.019, 0.017] },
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
		capsule(plus(base, way, -0.02), plus(base, way, bones[0] + bones[1] + bones[2]), 0.0096, 0.0074),
	);
	const knobs = fingers
		.map(({ base, way, bones }) => [
			egg(plus(base, way, 0), [0.0098, 0.0108, 0.0115]),
			egg(plus(base, way, bones[0]), [0.0094, 0.0095, 0.0092]),
			egg(plus(base, way, bones[0] + bones[1]), [0.0083, 0.0083, 0.0078]),
			// 손끝의 살.
			egg(plus(plus(base, way, bones[0] + bones[1] + bones[2]), [0, -0.0012, 0]), [0.0074, 0.0072, 0.0098]),
		])
		.flat();
	/** 손등에 서는 힘줄. */
	const cords = fingers.map(({ base }) =>
		capsule([base[0] * 0.45, 0.0105, -0.012], [base[0], 0.0115, KNUCKLE.depth], 0.0034, 0.0042),
	);
	const palm = egg([0, 0.002, -0.046], [0.042, 0.0165, 0.052]);
	const wrist = capsule([0, 0, 0.05], [0, 0, -0.012], 0.0235, 0.0225);
	const ball = capsule([-side * 0.02, -0.003, -0.018], [-side * 0.045, -0.008, -0.052], 0.0165, 0.0118);
	const thumb = capsule([-side * 0.045, -0.008, -0.052], [-side * 0.05, -0.0125, -0.086], 0.0108, 0.0086);
	const joint = egg([-side * 0.046, -0.0085, -0.055], [0.0126, 0.0118, 0.0112]);

	const field: Field = (left, lift, depth) => {
		const ray = Math.min(...rays.map((part) => part(left, lift, depth)));
		const knob = Math.min(...knobs.map((part) => part(left, lift, depth)));
		const cord = Math.min(...cords.map((part) => part(left, lift, depth)));
		const back = melt(melt(palm(left, lift, depth), wrist(left, lift, depth), 0.022), cord, 0.005);
		const pinch = melt(
			melt(ball(left, lift, depth), thumb(left, lift, depth), 0.006),
			joint(left, lift, depth),
			0.005,
		);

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

	return { fingers, geometry: weigh(bake(field, [-0.085, -0.04, -0.19], [0.085, 0.04, 0.085], 0.0026), pick) };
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

/** 후드 위에 걸친 헤드폰. 뒷모습과 옆모습에서도 누구인지 읽히게 한다. */
const buildPhones = () => {
	const root = new Group();
	const cream = ink('#f4ead6');
	const dark = ink('#1d1740');
	const pink = ink('#ff2d78', { glow: 0.7 });
	const arc = (wide: number, high: number, from: number, to: number) =>
		new CatmullRomCurve3(
			Array.from({ length: 13 }, (_, index) => {
				const angle = mix(from, to, index / 12);

				return new Vector3(Math.cos(angle) * wide, 1.262 + Math.sin(angle) * high, -0.088);
			}),
		);

	root.add(
		new Mesh(new TubeGeometry(arc(0.139, 0.166, 0.1, Math.PI - 0.1), 48, 0.0075, 10), cream),
		// 정수리에 닿는 쿠션.
		new Mesh(new TubeGeometry(arc(0.134, 0.159, Math.PI * 0.3, Math.PI * 0.7), 24, 0.0135, 12), dark),
	);
	SIDES.forEach((side) => {
		const cup = new Group();
		const disc = (profile: readonly (readonly [number, number])[], material: ShaderMaterial) =>
			new Mesh(turned(profile, 36), material);

		cup.add(
			disc([[0, -0.012], [0.034, -0.012], [0.045, -0.004], [0.045, 0.008], [0.038, 0.014], [0, 0.014]], dark), // prettier-ignore
			disc([[0.04, 0.013], [0.04, 0.026], [0.034, 0.033], [0, 0.034]], cream), // prettier-ignore
			disc([[0.017, 0.033], [0.017, 0.037], [0.024, 0.037], [0.024, 0.033]], pink), // prettier-ignore
		);
		cup.position.set(side * 0.121, 1.24, -0.088);
		cup.rotation.z = side * (-Math.PI / 2 + 0.06);
		root.add(cup);
	});

	return root;
};

type Point = readonly [number, number];

/** 입술에 긋는 선. 끝점 사이를 부드럽게 잇는다. */
const MOUTH_LINES: Readonly<Record<'rest' | 'flat' | 'smirk', readonly Point[]>> = {
	rest: [[-0.0185, 1.1802], [0, 1.1793], [0.0185, 1.1804]], // prettier-ignore
	flat: [[-0.0165, 1.1777], [0, 1.1798], [0.0165, 1.1779]], // prettier-ignore
	smirk: [[-0.0195, 1.1795], [-0.007, 1.1786], [0.0085, 1.1795], [0.0225, 1.1868]], // prettier-ignore
};

const oval = (left: number, lift: number, wide: number, high: number, square = 1): Point[] =>
	Array.from({ length: 28 }, (_, index) => {
		const angle = (index / 28) * Math.PI * 2;
		const [aside, above] = [Math.cos(angle), Math.sin(angle)];

		return [
			left + Math.sign(aside) * Math.abs(aside) ** square * wide,
			lift + Math.sign(above) * Math.abs(above) ** square * high,
		];
	});

/** 웃는 입. 윗변은 얕고 아랫변은 깊다. `low`로 이만 남긴다. */
const laugh = (low: number): Point[] => {
	const edge = (sag: number) =>
		Array.from({ length: 13 }, (_, index): Point => {
			const share = index / 6 - 1;

			return [share * 0.0215, 1.1872 - (1 - share * share) * sag + share * 0.0007];
		});

	return [...edge(0.0065), ...edge(low).reverse().slice(1, -1)];
};

/** 머리. 안경에는 늘 코드가 비친다. 표정은 눈썹과 입이 맡는다. 눈동자는 그리지 않는다. */
const buildHead = (lens: ShaderMaterial) => {
	const head = new Group();
	const skin = ink('#f2b48c');
	const hair = ink('#1c1838', { gloss: 0.16 });
	const metal = ink('#f6ecd6', { glow: 0.5 });
	const cream = ink('#fff6e2', { glow: 0.35 });
	const dark = ink('#2a0a2e');
	const face = headField();
	/** 얼굴 살 위의 점. 눈썹과 입이 살에서 뜨지 않게 한다. */
	const on = (left: number, lift: number, off = -0.0008): Spot => [left, lift, frontOf(face, left, lift) - off];
	const line = (points: readonly Point[], thick: number, material: ShaderMaterial, off = 0.0004) =>
		new Mesh(new TubeGeometry(new CatmullRomCurve3(points.map(([left, lift]) => new Vector3(...on(left, lift, off)))), 24, thick, 6), material); // prettier-ignore
	/** 살 위에 붙인 조각. 가운데에서 네 겹으로 넓혀 살의 굴곡을 따라간다. */
	const patch = (outline: readonly Point[], off: number, material: ShaderMaterial) => {
		const middle = [0, 1].map((axis) => outline.reduce((sum, spot) => sum + (spot[axis] ?? 0), 0) / outline.length);
		const [left = 0, lift = 0] = middle;
		const spots: number[] = [...on(left, lift, off)];
		const faces: number[] = [];

		for (let i = 1; i <= 4; i += 1) {
			outline.forEach(([toLeft, toLift], index) => {
				const next = (index + 1) % outline.length;
				const [here, there] = [1 + (i - 1) * outline.length, 1 + (i - 2) * outline.length];

				spots.push(...on(mix(left, toLeft, i / 4), mix(lift, toLift, i / 4), off));
				faces.push(...(i === 1 ? [0, here + index, here + next] : [there + index, here + index, here + next, there + index, here + next, there + next])); // prettier-ignore
			});
		}

		const geometry = new BufferGeometry();

		geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
		geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((spots.length / 3) * 2), 2));
		geometry.setIndex(faces);
		geometry.computeVertexNormals();

		return new Mesh(geometry, material);
	};
	const group = (...parts: readonly Mesh[]) => new Group().add(...parts);
	const mouths: Readonly<Record<Mouth, Object3D>> = {
		rest: line(MOUTH_LINES.rest, 0.0013, hair),
		flat: line(MOUTH_LINES.flat, 0.0014, hair),
		smirk: line(MOUTH_LINES.smirk, 0.0014, hair),
		grin: group(patch(laugh(0.0225), 0.0012, dark), patch(laugh(0.0145), 0.0024, cream)),
		gasp: group(patch(oval(0, 1.1745, 0.0098, 0.0125), 0.0012, dark), patch(oval(0, 1.1685, 0.0062, 0.0045), 0.0024, ink('#ff5a7d'))), // prettier-ignore
		grit: group(
			patch(oval(0, 1.1785, 0.0205, 0.0072, 0.55), 0.0014, cream),
			line([[-0.0195, 1.1785], [0, 1.1785], [0.0195, 1.1785]], 0.0007, dark, 0.0016), // prettier-ignore
			...[-0.0125, -0.0042, 0.0042, 0.0125].map((left) => line([[left, 1.1725], [left, 1.1785], [left, 1.1845]], 0.0005, dark, 0.0016)), // prettier-ignore
		),
	};

	head.add(
		new Mesh(bake(face, [-0.1, 1, -0.28], [0.1, 1.38, 0.03], 0.0042), skin),
		new Mesh(bake(hairField(), [-0.105, 1.165, -0.27], [0.105, 1.385, -0.04], 0.0034), hair),
		...Object.values(mouths),
		buildPhones(),
		drawn([-0.009, 1.25, -0.2395], [0.009, 1.25, -0.2395], 0.0026, metal),
	);

	const sides = SIDES.map((side) => {
		const ring = new Mesh(new TorusGeometry(0.0295, 0.003, 8, 36), metal);
		const glass = new Mesh(new CircleGeometry(0.0288, 36), lens);
		const brow = new Group().add(
			...[
				drawn(on(side * 0.017, 1.2815), on(side * 0.037, 1.2865), 0.0032, hair),
				drawn(on(side * 0.037, 1.2865), on(side * 0.055, 1.2835), 0.0023, hair),
			].map((part) => {
				part.position.sub(new Vector3(side * 0.036, 1.284, -0.215));

				return part;
			}),
		);

		brow.position.set(side * 0.036, 1.284, -0.215);
		ring.position.set(side * 0.0375, 1.246, -0.238);
		glass.position.set(side * 0.0375, 1.246, -0.2385);
		glass.rotation.y = Math.PI;
		head.add(ring, glass, brow, drawn([side * 0.067, 1.25, -0.236], [side * 0.073, 1.25, -0.15], 0.0025, metal)); // prettier-ignore

		return { side, brow };
	});

	const emote = ({ brow: raised, knit, mouth }: Act) => {
		Object.entries(mouths).forEach(([name, part]) => {
			part.visible = name === mouth;
		});
		sides.forEach(({ side, brow }) => {
			brow.position.set(side * (0.036 - Math.max(knit, 0) * 0.0025), 1.284 + raised * 0.0075 - Math.max(knit, 0) * 0.0025, -0.2155); // prettier-ignore
			brow.rotation.z = side * knit * 0.32;
		});
	};

	return { head, emote };
};

/** 앉은 오른쪽 다리. 왼쪽은 이것을 뒤집어 쓴다. 청바지는 무릎 뒤와 발목에서 접히고, 발은 바닥을 딛는다. 엉덩이 높이는 의자 방석에 맞춘다. */
const buildLeg = (denim: ShaderMaterial, canvas: ShaderMaterial, rubber: ShaderMaterial) => {
	const root = new Group();
	const hip: Spot = [0.082, 0.548, 0.06];
	const knee: Spot = [0.135, 0.545, -0.37];
	const ankle: Spot = [0.13, 0.13, -0.305];
	const seat = egg([0.07, 0.55, 0.08], [0.098, 0.092, 0.125]);
	const thigh = capsule(hip, knee, 0.083, 0.06);
	const cap = egg(plus(knee, [0, 0.004, -0.012]), [0.061, 0.062, 0.062]);
	const shin = capsule(knee, ankle, 0.058, 0.047);
	const cuff = capsule(plus(ankle, [0, 0.012, 0]), plus(ankle, [0, -0.022, 0]), 0.052);
	const leg: Field = (left, lift, depth) => {
		const upper = melt(seat(left, lift, depth), thigh(left, lift, depth), 0.05);
		const lower = melt(shin(left, lift, depth), cap(left, lift, depth), 0.03);
		const bent = smooth(clamp01(1 - Math.hypot(lift - 0.52, depth + 0.31) / 0.12));
		const heap = smooth(clamp01((0.27 - lift) / 0.12));

		return (
			melt(melt(upper, lower, 0.028), cuff(left, lift, depth), 0.008) +
			fold(depth * 42 + lift * 50 + left * 6) * 0.009 * bent +
			fold(lift * 62 + left * 18 + depth * 14) * 0.008 * heap +
			fold(depth * 20 + left * 22) * 0.005 * smooth(clamp01((depth + 0.15) * 6))
		);
	};

	// 운동화. 발목이 원점이고 앞코가 -z다.
	const shoe = new Group();
	const print: Field = (left, lift, depth) =>
		melt(
			Math.hypot(left, depth + 0.105) - 0.0465,
			capsule([0, 0, 0.045], [0, 0, -0.07], 0.0385, 0.041)(left, 0, depth),
			0.03,
		) +
		lift * 0.1;
	const toe = egg([0, 0.034, -0.1], [0.044, 0.036, 0.052]);
	const vamp = capsule([0, 0.05, -0.075], [0, 0.092, 0.0], 0.034, 0.04);
	const heel = capsule([0, 0.05, 0.035], [0, 0.115, 0.03], 0.039, 0.0385);
	const upper: Field = (left, lift, depth) =>
		both(
			melt(melt(toe(left, lift, depth), vamp(left, lift, depth), 0.022), heel(left, lift, depth), 0.024),
			0.02 - lift,
			0.004,
		);

	shoe.add(
		new Mesh(bake(upper, [-0.06, 0, -0.17], [0.06, 0.17, 0.09], 0.0055), canvas),
		new Mesh(
			bake((...spot) => both(print(...spot), Math.abs(spot[1] - 0.0145) - 0.0145, 0.006), [-0.06, -0.01, -0.17], [0.06, 0.04, 0.1], 0.005), // prettier-ignore
			rubber,
		),
		...[0, 1, 2, 3].map((row) => {
			const depth = mix(-0.092, -0.044, row / 3);
			let lift = 0.17;

			for (let i = 0; i < 40; i += 1) {
				lift -= upper(0.014, lift, depth) * 0.7;
			}

			return drawn([-0.018, lift, depth], [0.018, lift, depth - 0.003], 0.0034, rubber);
		}),
	);
	shoe.position.set(ankle[0], 0, ankle[2] - 0.028);
	shoe.rotation.y = -0.12;
	root.add(
		new Mesh(
			bake(leg, [-0.03, 0.07, -0.46], [0.23, 0.67, 0.24], 0.0098), // prettier-ignore
			denim,
		),
		shoe,
	);

	return root;
};

export const buildCoder = (code: Texture) => {
	const skin = ink('#f2b48c');
	const cord = ink('#ff2d6f', { glow: 0.65 });
	const lens = ink('#bff6ff', { glow: 1, map: code });
	const metal = ink('#f6ecd6', { glow: 0.3 });
	const knit = ink('#22307c');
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
	const cloth = weigh(bake(hoodieField(), [-0.4, 0.46, -0.45], [0.4, 1.14, 0.24], 0.0088), (spot) => {
		const [one = 0, two = 0] = forearms.map((share) => share(spot));

		return [
			[0, 1 - one - two],
			[1, one],
			[2, two],
		];
	});
	const fabric = ink('#2b3a8f');
	const root = rig(cloth, fabric, [torso, ...elbows], [torso, ...elbows]);
	const hood = new Mesh(bake(hoodField(), [-0.16, 1.02, -0.26], [0.16, 1.45, 0.15], 0.0056), fabric);
	const lining = new Mesh(bake(liningField(), [-0.15, 1.03, -0.24], [0.15, 1.43, 0.14], 0.0072), ink('#1a1552', { gloss: 0.1 })); // prettier-ignore
	const hem = new Mesh(ribbed(0.152, 0.062, 44), knit);
	const [denim, canvas, rubber] = [ink('#6f86cf'), ink('#ff5a3c'), ink('#f4ead6')];
	const right = buildLeg(denim, canvas, rubber);
	const legs = [right.clone(), right];
	const { head, emote } = buildHead(lens);

	const cords = SIDES.map((side) => {
		const string = new Group();

		string.position.set(side * 0.042, 1.07, frontOf(hoodSkin(), side * 0.042, 1.07) - 0.001);
		// 끈 끝의 매듭과 금속 팁, 끈이 나오는 구멍.
		string.add(
			drawn([0, 0, 0], [0, -0.155, 0], 0.0042, cord),
			drawn([0, -0.146, 0], [0, -0.153, 0], 0.0078, cord),
			drawn([0, -0.16, 0], [0, -0.178, 0], 0.0048, metal),
			new Mesh(new TorusGeometry(0.0085, 0.0028, 8, 18), metal),
		);

		return string;
	});

	// 후드 앞섶 사이로 보이는 티셔츠 깃. 목이 기운 만큼 앞이 처진다.
	const crew = new Mesh(new TorusGeometry(0.0535, 0.0075, 10, 40), ink('#f4ead6'));

	crew.position.set(0, 1.098, -0.062);
	crew.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(0, 0.13, -0.08).normalize());
	hem.scale.z = 0.8;
	hem.position.set(0, 0.522, 0.055);
	// 머리와 후드는 목덜미를 축으로 함께 움직인다. 따로 두면 얼굴이 후드 속에서 미끄러진다.
	const nape = new Group();

	nape.position.set(0, 1.08, -0.03);
	[head, hood, lining, ...cords].forEach((part) => {
		part.position.sub(nape.position);
		nape.add(part);
	});
	torso.add(nape, crew, hem);
	legs[0]?.scale.setX(-1);
	root.add(...legs);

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

			const plate = new Mesh(new SphereGeometry(1, 12, 8), skin);

			plate.scale.set(0.0052, 0.0017, 0.0068);
			plate.position.set(0, 0.0067, -bones[2] - 0.0005);
			chain[2].add(plate);

			return chain;
		});
		const hand = rig(geometry, skin, [palm], [palm, ...joints.flat()]);

		hand.position.set(...plus([0, 0, 0], reachOf(side), 1.13));

		// 손목을 조이는 시보리. 아래팔 뼈를 따라간다.
		const cuff = new Mesh(ribbed(0.047, 0.044), knit);

		cuff.position.set(...plus([0, 0, 0], reachOf(side), 1.03));
		cuff.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...reachOf(side)).normalize());
		elbows[which]?.add(hand, cuff);

		return { side, hand, joints };
	});

	const [goal, rest, way, face] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
	const [aim, twirl] = [new Quaternion(), new Quaternion()];

	/** `fury`는 0(멈춤)~1(미친 듯이), `raise`는 왼손과 오른손을 치켜든 정도, `act`는 이 순간의 표정과 자세. */
	const pose = (time: number, fury: number, raise: readonly [number, number], act: Act) => {
		// 앉은 사람은 이유 없이 좌우로 흔들리지 않는다. 숨을 쉬고, 타자 박자에 맞춰 앞뒤로만 끄덕인다.
		const breath = Math.sin(time * 1.7);

		emote(act);
		// 허리(HIP)를 축으로 기울인다. 바닥을 축으로 돌리면 엉덩이가 의자에서 미끄러진다.
		torso.rotation.set(act.lean + breath * 0.005, act.twist, 0);
		torso.position.set(0, HIP, 0).sub(way.set(0, HIP, 0).applyEuler(torso.rotation));
		torso.position.y += breath * 0.0015 + Math.abs(Math.sin(time * 17)) * 0.003 * fury;
		torso.updateMatrix();
		nape.rotation.set(
			act.nod - act.lean * 0.5 + Math.sin(time * 1.7 - 0.7) * -0.009 + Math.sin(time * 6.5) * 0.014 * fury,
			act.turn,
			act.tilt,
		);
		// 몰입하면 한쪽 다리를 떤다.
		legs.forEach((leg, index) => {
			leg.rotation.x = index ? Math.abs(Math.sin(time * 19)) * 0.022 * fury : 0;
		});
		cords.forEach((string, index) => {
			string.rotation.set(
				0.2 + Math.sin(time * 15 + index) * 0.12 * fury,
				0,
				Math.sin(time * 11 + index * 2) * 0.04 * fury,
			);
		});
		hands.forEach(({ side, hand, joints }, which) => {
			const travel = Math.sin(time * 7.3 + which * 2) * 0.6 + Math.sin(time * 12.1 + which) * 0.4;
			const lifted = raise[which] ?? 0;

			// 몸을 기울여도 손은 자판 위에 남는다. 왼손만 안경이나 턱으로 떠난다.
			const arm = elbows[which] ?? torso;
			const free = side < 0 ? Math.max(act.push, act.chin) : 0;
			const busy = fury * (1 - free);
			const from = elbowOf(side);

			rest.set(...reachOf(side));
			goal.set(...plus(from, reachOf(side)));
			goal.lerp(face.set(...(act.push > act.chin ? AT_GLASSES : AT_CHIN)).applyMatrix4(torso.matrix), free);
			way.set(...from).applyMatrix4(torso.matrix);
			goal.sub(way);

			const stretch = goal.length() - rest.length();

			aim.setFromUnitVectors(rest.normalize(), goal.normalize());
			arm.position.copy(way).addScaledVector(goal, stretch);
			arm.rotation.set(
				Math.abs(Math.sin(time * 13 + which * 1.6)) * 0.05 * busy + lifted * 0.6,
				travel * 0.09 * busy,
				0,
			);
			arm.quaternion.premultiply(aim);
			arm.quaternion.multiply(twirl.setFromAxisAngle(rest.normalize(), side * -1.5 * free));
			hand.rotation.set(
				0.1 + Math.sin(time * 19 + which) * 0.1 * busy - lifted * 0.25,
				side * 0.16 - travel * 0.12 * busy,
				side * mix(-0.08, -1.2, free),
			);
			joints.forEach(([knuckle, middle, tip], index) => {
				const hit = strike(time, index + which * 4, fury) * busy;
				// 안경은 검지만 펴서 민다. 턱을 괼 때는 가볍게 주먹을 쥔다.
				const curl = free * (act.push > act.chin && index === 0 ? 0.1 : 1);

				knuckle.rotation.x = 0.34 - hit * 0.6 - (1 - busy) * 0.1 - curl * 1.1;
				middle.rotation.x = -0.6 + hit * 0.12 - curl * 0.8;
				tip.rotation.x = -0.36 + hit * 0.1 - curl * 0.4;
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
