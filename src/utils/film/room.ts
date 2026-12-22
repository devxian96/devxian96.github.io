import {
	BoxGeometry,
	CatmullRomCurve3,
	CylinderGeometry,
	Group,
	Mesh,
	PlaneGeometry,
	TubeGeometry,
	Vector3,
} from 'three';
import type { ShaderMaterial } from 'three';
import { FILM } from '@/constants/film';
import { actAt } from '@/utils/film/acting';
import { buildCoder } from '@/utils/film/coder';
import { crop, ink } from '@/utils/film/ink';
import { buildKeyboard } from '@/utils/film/keyboard';
import { buildKitty } from '@/utils/film/kitty';
import { chance, clamp01, mix, pulse, ramp, smooth, track } from '@/utils/film/math';
import { editor } from '@/utils/film/prints';
import { buildRoomProps } from '@/utils/film/roomProps';
import { fuse, slab, turned } from '@/utils/film/shapes';
import { codeSheet, facing, lettering, noticeSheet } from '@/utils/film/sheets';
import { blinkAt, displayAt, furyAt, raiseAt, SELF_AT, timingAt } from '@/utils/film/story';

/** 청년의 방. 단위는 미터, 책상 윗면은 y 0.745, 창은 -z 쪽 벽에 있다. */

const DESK = 0.745;

/** 가운데(x, y, z)와 크기(너비, 높이, 깊이). */
type Box = readonly [number, number, number, number, number, number];

const box = (material: ShaderMaterial, [left, lift, depth, wide, tall, deep]: Box) => {
	const mesh = new Mesh(new BoxGeometry(wide, tall, deep), material);

	mesh.position.set(left, lift, depth);

	return mesh;
};

/** 걸린 시간만큼 쌓이는 머그잔. [놓이는 시각, x, 바닥 높이, z, 크기]. 2.3일은 두 잔 하고 작은 한 잔이다. */
const MUGS: readonly (readonly [number, number, number, number, number])[] = [
	[timingAt(0) + 0.2, 0.46, 0, -0.5, 1],
	[timingAt(0) + 0.6, 0.6, 0, -0.42, 1],
	[timingAt(0) + 1, 0.5, 0, -0.34, 0.55],
	[timingAt(1) + 0.2, 0.74, 0, -0.5, 1],
	[timingAt(1) + 0.5, 0.64, 0, -0.6, 1],
	...Array.from({ length: 12 }, (_, index) => {
		const layer = Math.floor(index / 2) + 1;
		const odd = index % 2 === 1;

		return [timingAt(2) + 0.1 + index * 0.11, odd ? 0.6 : 0.46, layer * 0.094, odd ? -0.42 : -0.5, 1] as const;
	}),
];

/** 효과음 글자. [글자, 켜지는 시각, 꺼지는 시각, x, y, z, 높이, 기울기]. */
const NOISES: readonly (readonly [string, number, number, number, number, number, number, number])[] = [
	['쾅', FILM.makeAt, FILM.makeAt + 1, 0.06, 0.88, -0.52, 0.085, 0.16],
	['탁', FILM.restartAt, FILM.restartAt + 0.45, 0.02, 0.9, -0.46, 0.07, -0.1],
];

/** 바퀴 다섯 개 달린 사무용 의자. 첫 장면에서 등받이가 앞에 크게 보인다. */
const buildChair = (frame: ShaderMaterial, trim: ShaderMaterial) => {
	const root = new Group();
	const cloth = ink('#33258a');
	const legs = Array.from({ length: 5 }, (_, index) =>
		fuse(
			slab(0.05, 0.035, 0.3, 0.012).rotateX(0.12).translate(0, 0.085, 0.15),
			new CylinderGeometry(0.03, 0.03, 0.045, 18).rotateZ(Math.PI / 2).translate(0, 0.03, 0.29),
		).rotateY((index / 5) * Math.PI * 2),
	);

	root.add(
		new Mesh(
			fuse(
				...legs,
				new CylinderGeometry(0.024, 0.032, 0.3, 18).translate(0, 0.22, 0),
				slab(0.24, 0.035, 0.24).translate(0, 0.36, 0),
				// 등받이를 잡는 척추와 팔걸이 기둥.
				slab(0.07, 0.42, 0.035).translate(0, 0.52, 0.262),
				...[-1, 1].flatMap((side) => [
					slab(0.035, 0.21, 0.06).translate(side * 0.265, 0.47, 0.12),
					slab(0.14, 0.03, 0.05).translate(side * 0.2, 0.375, 0.12),
				]),
			),
			frame,
		),
		new Mesh(slab(0.48, 0.085, 0.46, 0.035).translate(0, 0.415, 0.05), cloth),
		// 허리와 어깨에서 두 쪽으로 나뉜 등받이.
		new Mesh(slab(0.43, 0.2, 0.06, 0.028).translate(0, 0.6, 0.225), cloth),
		new Mesh(slab(0.47, 0.2, 0.06, 0.028).translate(0, 0.815, 0.232), cloth),
		new Mesh(slab(0.3, 0.014, 0.07, 0.006).translate(0, 0.708, 0.23), trim),
		new Mesh(
			fuse(...[-1, 1].map((side) => slab(0.065, 0.028, 0.25, 0.012).translate(side * 0.268, 0.585, 0.09))),
			frame,
		),
	);

	return root;
};

/** 머그잔 하나의 모양. 입술과 굽, 손잡이까지 있다. */
const buildMug = () => ({
	cup: turned(
		[
			[0, -0.046],
			[0.031, -0.046],
			[0.033, -0.041],
			[0.0375, -0.037],
			[0.041, -0.024],
			[0.0415, 0.042],
			[0.0405, 0.046],
			[0.0375, 0.0465],
			[0.0362, 0.043],
			[0.0355, -0.036],
			[0, -0.038],
		],
		36,
	),
	grip: new TubeGeometry(
		new CatmullRomCurve3([
			new Vector3(0.038, 0.029, 0),
			new Vector3(0.058, 0.032, 0),
			new Vector3(0.071, 0.016, 0),
			new Vector3(0.067, -0.012, 0),
			new Vector3(0.039, -0.026, 0),
		]),
		28,
		0.0062,
		10,
	),
	coffee: new CylinderGeometry(0.0362, 0.0362, 0.002, 28).translate(0, 0.026, 0),
	band: new CylinderGeometry(0.0419, 0.0419, 0.012, 36, 1, true).translate(0, -0.012, 0),
});

export const buildRoom = () => {
	const root = new Group();
	const code = codeSheet();
	const coder = buildCoder(code);
	const kitty = buildKitty();
	const props = buildRoomProps();
	const keyboard = buildKeyboard();
	const wall = ink('#3a2a78');
	const wood = ink('#8a4b5e');
	const dark = ink('#1d1740');
	const cream = ink('#f4ead6');
	const pink = ink('#ff2d78', { glow: 1 });

	const shell: readonly (readonly [ShaderMaterial, Box])[] = [
		// 방의 껍데기. 창은 가로 3.4m, 세로 2.1m로 뚫려 있다.
		[wood, [0, -0.02, 0.4, 5, 0.04, 4.6]],
		[wall, [0, 2.92, 0.4, 5, 0.04, 4.6]],
		[wall, [-2.45, 1.45, 0.4, 0.04, 2.9, 4.6]],
		[wall, [2.45, 1.45, 0.4, 0.04, 2.9, 4.6]],
		[wall, [0, 1.45, 2.65, 5, 2.9, 0.04]],
		[wall, [-2.08, 1.45, -1.75, 0.76, 2.9, 0.08]],
		[wall, [2.08, 1.45, -1.75, 0.76, 2.9, 0.08]],
		[wall, [0, 0.25, -1.75, 3.4, 0.5, 0.08]],
		[wall, [0, 2.76, -1.75, 3.4, 0.32, 0.08]],
		[dark, [-0.62, 1.55, -1.76, 0.035, 2.1, 0.05]],
		[dark, [1.02, 1.55, -1.76, 0.035, 2.1, 0.05]],
		[dark, [0, 2.02, -1.76, 3.4, 0.03, 0.05]],
		// 책상과 의자.
		[wood, [0, DESK - 0.02, -0.64, 2, 0.04, 0.86]],
		[dark, [-0.92, 0.36, -0.64, 0.05, 0.72, 0.8]],
		[dark, [0.92, 0.36, -0.64, 0.05, 0.72, 0.8]],
		// 서랍 둘과 손잡이.
		[dark, [0.68, 0.61, -0.62, 0.4, 0.2, 0.7]],
		[wood, [0.68, 0.66, -0.262, 0.385, 0.088, 0.016]],
		[wood, [0.68, 0.563, -0.262, 0.385, 0.088, 0.016]],
		[cream, [0.68, 0.664, -0.248, 0.12, 0.014, 0.018]],
		[cream, [0.68, 0.567, -0.248, 0.12, 0.014, 0.018]],
		[pink, [0, DESK + 0.006, -1.062, 2, 0.012, 0.012]],
		// 창턱과 걸레받이.
		[cream, [0, 0.515, -1.68, 3.5, 0.035, 0.2]],
		[dark, [0, 0.06, 2.62, 4.9, 0.12, 0.03]],
		[dark, [2.42, 0.06, 0.4, 0.03, 0.12, 4.5]],
		[dark, [-2.42, 0.06, 0.4, 0.03, 0.12, 4.5]],
		// 선반.
		[wood, [1.95, 1.5, -0.6, 0.5, 0.03, 1.4]],
		[wood, [1.95, 1.95, -0.6, 0.5, 0.03, 1.4]],
		...[1.44, 1.89].flatMap((lift): (readonly [ShaderMaterial, Box])[] =>
			[-1.1, -0.1].map((depth) => [dark, [2.12, lift, depth, 0.5, 0.09, 0.02]]),
		),
	];

	root.add(
		...shell.map(([material, shape]) => box(material, shape)),
		buildChair(dark, pink),
		// 모니터. 얇은 테두리와 턱, 불룩한 뒤판, 목과 받침.
		new Mesh(
			fuse(
				slab(0.9, 0.54, 0.028, 0.01).translate(0, 1.115, -0.957),
				slab(0.42, 0.28, 0.05, 0.022).translate(0, 1.1, -0.985),
				slab(0.062, 0.26, 0.022, 0.008).translate(0, 0.875, -1.0),
				turned([[0, 0], [0.128, 0], [0.132, 0.005], [0.126, 0.012], [0.03, 0.016], [0, 0.016]], 44).translate(0, DESK, -0.965), // prettier-ignore
			),
			dark,
		),
		new Mesh(slab(0.026, 0.006, 0.004, 0.0015).translate(0.4, 0.862, -0.942), pink),
	);

	// 화면. 코드, 빈 결과, 오류를 같은 자리에 두고 하나만 보인다.
	const pane = new PlaneGeometry(0.86, 0.484);
	const screens = {
		code: new Mesh(pane, ink('#ffffff', { glow: 1, map: code })),
		void: new Mesh(
			pane,
			ink('#ffffff', { glow: 1, map: noticeSheet('결과 없음', '> 찾는 중...', '#eafaff', '#0a1238') }),
		),
		error: new Mesh(
			pane,
			ink('#ffffff', { glow: 1, map: noticeSheet('ERROR', '> 응답 없음', '#ffe9df', '#d0103a') }),
		),
		off: new Mesh(pane, ink('#0a0818', { glow: 1 })),
	};
	const second = new Group();
	const secondCode = ink('#ffffff', { glow: 1, map: code });
	const secondPane = new Mesh(new PlaneGeometry(0.3, 0.53), secondCode);
	const caret = new Mesh(new PlaneGeometry(0.035, 0.085), ink('#7df0ff', { glow: 1 }));

	Object.values(screens).forEach((screen) => screen.position.set(0, 1.12, -0.938));
	caret.position.set(0.28, 1.085, -0.934);
	secondPane.position.z = 0.015;
	second.add(
		new Mesh(
			fuse(
				slab(0.33, 0.56, 0.026, 0.009),
				slab(0.045, 0.14, 0.022, 0.008).translate(0, -0.31, -0.02),
				slab(0.2, 0.014, 0.15, 0.005).translate(0, -0.368, 0),
			),
			dark,
		),
		secondPane,
	);
	second.position.set(0.7, 1.12, -0.88);
	second.rotation.y = -0.42;
	root.add(...Object.values(screens), second, caret);

	const tints = ['#ff5a3c', '#f4ead6', '#00aaff', '#ffd23f'].map((color) => ink(color, { glow: 0.5 }));
	const inner = ink('#4a1f2e');
	const { cup, grip, coffee, band } = buildMug();
	const mugs = MUGS.map(([at, left, lift, depth, size], index) => {
		const mug = new Group();
		const tint = tints[index % tints.length] ?? cream;

		mug.add(new Mesh(cup, tint), new Mesh(grip, tint), new Mesh(coffee, inner));

		if (index % 2 === 0) {
			mug.add(new Mesh(band, index % 4 ? dark : cream));
		}

		mug.rotation.y = chance(index + 5) * 3 - 0.8;
		mug.scale.setScalar(size);
		root.add(mug);

		return { mug, at, left, lift, depth, size };
	});

	const noises = NOISES.map(([text, from, to, left, lift, depth, tall, tilt]) => {
		const mesh = lettering(text, tall, '#ffe14d');

		mesh.position.set(left, lift, depth);
		facing(mesh, tilt);

		return { mesh, from, to };
	});
	// 손 둘레에서 튀는 타자 소리.
	const taps = ['타', '닥', '타', '탁', '닥'].map((text) => facing(lettering(text, 0.05, '#ffffff')));

	root.add(...noises.map(({ mesh }) => mesh), ...taps);
	kitty.root.position.set(-0.62, DESK, -0.72);
	kitty.root.rotation.y = 0.5;
	screens.code.add(editor());
	keyboard.root.position.set(0, DESK, -0.562);
	root.add(coder.root, kitty.root, props.root, keyboard.root);

	const stack = (time: number) => {
		const sway = Math.sin(time * 5) * 0.012 * ramp(time, timingAt(2) + 1, 1);

		mugs.forEach(({ mug, at, left, lift, depth, size }) => {
			const fall = ramp(time, at, 0.16);

			mug.visible = time >= at;
			mug.position.set(left + sway * lift * 8, DESK + lift + 0.046 * size + (1 - fall * fall) * 0.4, depth);
			mug.rotation.z = -sway * 2 + pulse(time, at + 0.16, 0.3) * 0.08;
		});
	};

	const shout = (time: number, fury: number) => {
		noises.forEach(({ mesh, from, to }) => {
			mesh.visible = time >= from && time < to;
			mesh.scale.setScalar(0.7 + 0.45 * clamp01((time - from) * 9) - 0.15 * ramp(time, from + 0.12, 0.2));
		});
		taps.forEach((mesh, index) => {
			const step = Math.floor(time * 7 + index * 0.4);

			mesh.visible = fury > 0.6 && chance(step * 5 + index) < 0.7;
			mesh.position.set(
				mix(-0.3, 0.3, chance(step * 3 + index * 11)),
				mix(0.87, 1, chance(step * 7 + index * 5)),
				-0.5 + (chance(step + index * 23) - 0.5) * 0.12,
			);
			mesh.userData.tilt = (chance(step * 13 + index) - 0.5) * 0.9;
		});
	};

	/** 고양이는 소리 나는 쪽을 본다. */
	const watch = (time: number) => {
		const stare = smooth(ramp(time, SELF_AT + 0.5, 0.3));
		const nod = track(
			[
				[FILM.outAt, 0.1],
				[FILM.outAt + 0.2, -0.1],
				[FILM.restartAt, -0.1],
				[FILM.restartAt + 0.3, 0.15],
			],
			time,
		);
		const wander = Math.sin(Math.floor(time * 0.8) * 2.4) * 0.3;

		kitty.face.rotation.set(nod + stare * 0.35, 0.25 + mix(wander, 0.35, stare), stare * 0.25);
		kitty.eyes.forEach((ball) => {
			ball.scale.y = Math.max(0.08, 1 - pulse(time % 2.3, 1.9, 0.22) * 1.2);
		});
	};

	const pose = (time: number) => {
		const fury = furyAt(time);
		const self = time >= SELF_AT && time < FILM.closeAt ? 1 : 0;
		const display = displayAt(time);
		const flow = (time * 0.11 * (1 + self * 2)) % 1;

		coder.pose(time, fury, raiseAt(time), actAt(time));
		coder.shine(display === 'off' ? 0.12 : 1, flow);
		Object.entries(screens).forEach(([name, mesh]) => {
			mesh.visible = name === display;
		});
		crop(screens.code.material, 0, 1 - flow, 1, 0.56);
		crop(secondCode, 0, flow, 0.62, 1);
		secondPane.visible = display !== 'off';
		// 정전 뒤에는 컷이 짧다. 커서가 보이지 않는 채 지나가지 않게 켜지는 순간부터 박자를 센다.
		const waited = time - FILM.restartAt + 1.5;

		caret.visible = display === 'void' ? blinkAt(time) : display === 'off' && waited > 0 && waited % 0.9 < 0.62;
		caret.position.x = display === 'off' ? -0.36 : 0.28;
		keyboard.press(time, fury, self);
		stack(time);
		shout(time, fury);
		watch(time);
		props.pose(time);
	};

	return { root, pose };
};
