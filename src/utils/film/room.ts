import {
	BoxGeometry,
	CylinderGeometry,
	Group,
	InstancedMesh,
	Mesh,
	Object3D,
	PlaneGeometry,
	TorusGeometry,
} from 'three';
import type { ShaderMaterial } from 'three';
import { FILM } from '@/constants/film';
import { buildCoder } from '@/utils/film/coder';
import { crop, ink } from '@/utils/film/ink';
import { buildKitty } from '@/utils/film/kitty';
import { chance, clamp01, mix, pulse, ramp, smooth, track } from '@/utils/film/math';
import { editor } from '@/utils/film/prints';
import { buildRoomProps } from '@/utils/film/roomProps';
import { codeSheet, facing, lettering, noticeSheet } from '@/utils/film/sheets';
import { blinkAt, displayAt, furyAt, impactAt, raiseAt, SELF_AT, timingAt } from '@/utils/film/story';

/** 청년의 방. 단위는 미터, 책상 윗면은 y 0.745, 창은 -z 쪽 벽에 있다. */

const DESK = 0.745;
const COLUMNS = 14;
const ROWS = 5;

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

export const buildRoom = () => {
	const root = new Group();
	const code = codeSheet();
	const coder = buildCoder(code);
	const kitty = buildKitty();
	const props = buildRoomProps();
	const wall = ink('#3a2a78');
	const wood = ink('#8a4b5e');
	const dark = ink('#1d1740');
	const cream = ink('#f4ead6');
	const pink = ink('#ff2d78', { glow: 1 });
	const dummy = new Object3D();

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
		[pink, [0, DESK + 0.006, -1.062, 2, 0.012, 0.012]],
		[dark, [0, 0.62, 0.27, 0.44, 0.5, 0.05]],
		[dark, [0, 0.4, 0.06, 0.46, 0.07, 0.46]],
		[dark, [0, 0.2, 0.06, 0.05, 0.4, 0.05]],
		// 모니터와 자판 몸통.
		[dark, [0, 1.12, -0.955, 0.9, 0.53, 0.03]],
		[dark, [0, 0.82, -0.97, 0.05, 0.16, 0.03]],
		[dark, [0, DESK + 0.008, -0.95, 0.26, 0.014, 0.18]],
		[dark, [0, DESK + 0.012, -0.53, 0.46, 0.02, 0.165]],
		// 선반.
		[wood, [1.95, 1.5, -0.6, 0.5, 0.03, 1.4]],
		[wood, [1.95, 1.95, -0.6, 0.5, 0.03, 1.4]],
	];

	root.add(...shell.map(([material, shape]) => box(material, shape)));

	for (let i = 0; i < 18; i += 1) {
		const tall = 0.2 + chance(i) * 0.14;
		const spine = box([pink, cream, wood, dark][i % 4] ?? cream, [
			1.86,
			(i < 9 ? 1.515 : 1.965) + tall / 2,
			-1.2 + (i % 9) * 0.085,
			0.2,
			tall,
			0.03 + chance(i + 40) * 0.035,
		]);

		spine.rotation.x = i % 9 === 8 ? 0.28 : 0;
		root.add(spine);
	}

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
	second.add(box(dark, [0, 0, 0, 0.33, 0.56, 0.025]), box(dark, [0, -0.32, -0.02, 0.04, 0.12, 0.02]), secondPane);
	second.position.set(0.7, 1.12, -0.88);
	second.rotation.y = -0.42;
	root.add(...Object.values(screens), second, caret);

	// 자판. 엔터 하나만 분홍이다.
	const keys = new InstancedMesh(new BoxGeometry(0.0265, 0.013, 0.0265), cream, COLUMNS * ROWS);
	const enter = new Mesh(new BoxGeometry(0.045, 0.015, 0.0265), pink);

	enter.position.set(0.195, DESK + 0.027, -0.515);
	keys.frustumCulled = false;
	root.add(keys, enter);

	const tints = ['#ff5a3c', '#f4ead6', '#00aaff', '#ffd23f'].map((color) => ink(color, { glow: 0.5 }));
	const inner = ink('#4a1f2e');
	const cup = new CylinderGeometry(0.041, 0.037, 0.092, 24, 1, true);
	const base = new CylinderGeometry(0.037, 0.037, 0.06, 24);
	const grip = new TorusGeometry(0.026, 0.0065, 8, 20, Math.PI);
	const mugs = MUGS.map(([at, left, lift, depth, size], index) => {
		const mug = new Group();
		const tint = tints[index % tints.length] ?? cream;
		const handle = new Mesh(grip, tint);

		handle.position.x = 0.04;
		handle.rotation.z = -Math.PI / 2;
		mug.add(new Mesh(cup, tint), handle, new Mesh(base, inner));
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
	root.add(coder.root, kitty.root, props.root);

	const type = (time: number, fury: number, self: number) => {
		const beat = Math.floor(time * 12);

		// 손이 쉬지 않는 동안 자판이 춤춘다. 혼자 칠 때는 더 깊게 눌린다.
		for (let i = 0; i < COLUMNS * ROWS; i += 1) {
			const hit = chance(beat * 3 + i * 17) < 0.14 * Math.max(fury, self * 1.8) ? 0.006 + self * 0.003 : 0;
			const row = Math.floor(i / COLUMNS);

			dummy.position.set(
				-0.205 + (i % COLUMNS) * 0.0285,
				DESK + 0.028 + (ROWS - row) * 0.0012 - hit,
				-0.588 + row * 0.029,
			);
			dummy.updateMatrix();
			keys.setMatrixAt(i, dummy.matrix);
		}

		keys.instanceMatrix.needsUpdate = true;
		enter.position.y = DESK + 0.029 - impactAt(time) * 0.008;
	};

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

		coder.pose(
			time,
			fury,
			smooth(ramp(time, FILM.closeAt, 1.2)) * (1 - smooth(ramp(time, FILM.extraAt, 0.6))),
			raiseAt(time),
		);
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
		type(time, fury, self);
		stack(time);
		shout(time, fury);
		watch(time);
		props.pose(time);
	};

	return { root, pose };
};
