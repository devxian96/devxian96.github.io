import {
	BufferGeometry,
	CylinderGeometry,
	Float32BufferAttribute,
	Group,
	InstancedBufferAttribute,
	InstancedMesh,
	Mesh,
	Object3D,
} from 'three';
import { ink } from '@/utils/film/ink';
import { chance } from '@/utils/film/math';
import { fuse, slab, turned } from '@/utils/film/shapes';
import { paper } from '@/utils/film/sheets';
import { impactAt } from '@/utils/film/story';

/**
 * 75% 배열 기계식 자판. 줄마다 어긋난 배열, 키마다 다른 너비, 손끝이 닿는 오목한 윗면, 새긴 글자까지 실물을 따른다.
 * 원점은 바닥 가운데고, 치는 사람은 +z에 있다. 단위는 미터다.
 */

/** 키 한 칸의 간격. 손 크기에 맞춰 실물(19mm)보다 조금 크다. */
const PITCH = 0.0262;
const UNITS = 15;
const HIGH = 0.0125;
/** 키캡 밑면의 높이. */
const REST = 0.0205;
const CELL = 128;
const ACROSS = 16;

type Tone = 'cream' | 'blue' | 'pink';
/** 글자와 너비(칸), 색. 너비를 안 적으면 한 칸이다. */
type Key = readonly [string, number?, Tone?];

const plain = (letters: string): Key[] => letters.split(' ').map((letter) => [letter]);
const ROWS: readonly (readonly Key[])[] = [
	[['esc', 1, 'pink'], ...plain('F1 F2 F3 F4'), ...plain('F5 F6 F7 F8').map(([name]): Key => [name, 1, 'blue']), ...plain('F9 F10 F11 F12'), ['del', 1, 'blue']], // prettier-ignore
	[...plain('` 1 2 3 4 5 6 7 8 9 0 - ='), ['←', 2, 'blue']],
	[['tab', 1.5, 'blue'], ...plain('Q W E R T Y U I O P [ ]'), ['\\', 1.5]],
	[['caps', 1.75, 'blue'], ...plain("A S D F G H J K L ; '"), ['↵', 2.25, 'pink']],
	[['shift', 2.25, 'blue'], ...plain('Z X C V B N M , . /'), ['shift', 1.75, 'blue'], ['↑']],
	[['ctrl', 1.25, 'blue'], ['opt', 1.25, 'blue'], ['cmd', 1.25, 'blue'], ['', 6.25], ['fn', 1, 'blue'], ['ctrl', 1, 'blue'], ...plain('◀ ▼ ▶')], // prettier-ignore
];
/** 줄마다 키캡이 기운 정도. 옆에서 보면 손끝을 따라 오목한 곡선이 된다. */
const TILT = [0.16, 0.12, 0.05, 0, -0.06, -0.1];
const INKS: Record<Tone, readonly [string, string]> = {
	cream: ['#f4ead6', '#2a2160'],
	blue: ['#6f7fd8', '#f4ead6'],
	pink: ['#ff2d78', '#fff4e0'],
};

const KEYS = ROWS.flatMap((keys, row) => {
	let edge = 0;

	return keys.map(([text, wide = 1, tone = 'cream']) => {
		edge += wide;

		return { text, wide, tone, left: (edge - wide / 2 - UNITS / 2) * PITCH, depth: (row - 2.5) * PITCH, row };
	});
});

/** 키마다 한 칸씩 나눠 갖는 그림. 칸 전체가 키 색이라 옆면은 칸의 귀퉁이를 쓴다. */
const legends = () =>
	paper(CELL * ACROSS, CELL * Math.ceil(KEYS.length / ACROSS), (context) => {
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		KEYS.forEach(({ text, tone, wide }, index) => {
			const [left, top] = [(index % ACROSS) * CELL, Math.floor(index / ACROSS) * CELL];
			const [back, pen] = INKS[tone];

			context.fillStyle = back;
			context.fillRect(left, top, CELL, CELL);
			context.fillStyle = pen;
			context.save();
			context.translate(left + CELL / 2, top + CELL / 2);
			// 넓은 키는 윗면이 옆으로 늘어나니 글자를 그만큼 눌러 둔다.
			context.scale(1 / wide, 1);
			context.font = `700 ${text.length > 2 ? 40 : text.length > 1 ? 50 : 72}px ui-rounded, system-ui, sans-serif`;
			context.fillText(text, 0, 4);
			context.restore();
		});
	});

/** 모서리를 굴린 네모 둘레의 점. */
const outline = (wide: number, deep: number, round: number) =>
	Array.from({ length: 20 }, (_, index) => {
		const corner = Math.floor(index / 5);
		const angle = (corner + (index % 5) / 4) * (Math.PI / 2);
		const [across, down] = [corner === 0 || corner === 3 ? 1 : -1, corner < 2 ? 1 : -1];

		return [
			across * (wide - round) + Math.cos(angle) * round,
			down * (deep - round) + Math.sin(angle) * round,
		] as const;
	});

/** 키캡 하나. 아래가 넓고 위가 좁으며, 윗면은 좌우로 오목하다. */
const keycap = (units: number) => {
	const [wide, deep] = [(units * PITCH) / 2 - 0.0009, PITCH / 2 - 0.0009];
	const slope = 0.0031;
	// [들어간 정도, 높이, 모서리 둥글기].
	const rings = [
		[0, 0, 0.0016],
		[0.0003, 0.0028, 0.0018],
		[slope, HIGH - 0.0011, 0.0034],
		[slope + 0.0011, HIGH, 0.0036],
	].map(([inset = 0, lift = 0, round = 0]) =>
		outline(wide - inset, deep - inset, round).map(([left, depth]) => [left, lift, depth - lift * 0.05] as const),
	);
	const [spots, sheet]: [number[], number[]] = [[], []];
	const add = (corners: readonly (readonly [number, number, number])[], isTop: boolean) =>
		corners.forEach(([left, lift, depth]) => {
			spots.push(left, lift, depth);
			sheet.push(
				isTop ? 0.5 + (left / (wide - slope)) * 0.47 : 0.03,
				isTop ? 0.5 - (depth / (deep - slope)) * 0.47 : 0.03,
			);
		});
	/** 위아래 두 둘레를 잇는 벽. */
	const wall = (
		below: readonly (readonly [number, number, number])[],
		above: readonly (readonly [number, number, number])[],
		isTop: boolean,
	) =>
		above.forEach((corner, index) => {
			const next = (index + 1) % above.length;
			const [one, two, three] = [below[index] ?? corner, below[next] ?? corner, above[next] ?? corner];

			add([one, corner, two, two, corner, three], isTop);
		});

	rings.slice(1).forEach((ring, level) => wall(rings[level] ?? ring, ring, false));

	// 윗면. 둘레에서 가운데로 오므리며 손끝 자리만큼 내려앉힌다.
	const top = rings[3] ?? [];
	const dish = [1, 0.72, 0.4, 0].map((share) =>
		top.map(([left, lift, depth]) => [left * share, lift - 0.0014 * (1 - share * share), depth * share] as const),
	);

	dish.slice(1).forEach((ring, level) => wall(dish[level] ?? ring, ring, true));

	const shape = new BufferGeometry();

	shape.setAttribute('position', new Float32BufferAttribute(spots, 3));
	shape.setAttribute('uv', new Float32BufferAttribute(sheet, 2));
	shape.computeVertexNormals();

	return shape;
};

export const buildKeyboard = () => {
	const root = new Group();
	const map = legends();
	const caps = ink('#ffffff', { map, kind: 'PIECES', gloss: 0.35 });
	const loud = ink('#ffffff', { map, kind: 'PIECES', glow: 0.8 });
	const [wide, deep] = [UNITS * PITCH + 0.022, ROWS.length * PITCH + 0.02];
	const rim = 0.0085;
	const dummy = new Object3D();
	const down = Math.ceil(KEYS.length / ACROSS);

	root.add(
		// 몸통. 자판을 두른 테두리가 솟아 있다.
		new Mesh(
			fuse(
				slab(wide, 0.016, deep, 0.005).translate(0, 0.009, 0),
				...[-1, 1].flatMap((side) => [
					slab(rim, 0.018, deep, 0.0036).translate(side * (wide / 2 - rim / 2), 0.0165, 0),
					slab(wide, 0.018, rim, 0.0036).translate(0, 0.0165, side * (deep / 2 - rim / 2)),
				]),
				// 뒤쪽 받침 다리와 전선 꽂이.
				...[-1, 1].map((side) =>
					slab(0.05, 0.008, 0.012, 0.003).translate(side * 0.15, 0.003, -deep / 2 + 0.02),
				),
				new CylinderGeometry(0.0062, 0.0062, 0.02, 16)
					.rotateX(Math.PI / 2)
					.translate(-0.14, 0.013, -deep / 2 - 0.006),
			),
			ink('#3a2f8f'),
		),
		// 키 사이로 새는 빛.
		new Mesh(
			slab(wide - 0.016, 0.002, deep - 0.016, 0.0008).translate(0, 0.0178, 0),
			ink('#7a2bd8', { glow: 0.75 }),
		),
	);

	// 소리 조절 손잡이.
	const knob = new Mesh(
		turned([[0.0098, 0], [0.0102, 0.001], [0.0098, 0.013], [0.0088, 0.0145], [0, 0.0145]], 30), // prettier-ignore
		ink('#f4ead6'),
	);

	knob.add(new Mesh(slab(0.0016, 0.001, 0.006, 0.0004).translate(0, 0.0147, -0.004), ink('#ff2d78', { glow: 1 })));
	knob.position.set((UNITS / 2 - 0.5) * PITCH, 0.0195, -2.5 * PITCH);
	root.add(knob);

	// 너비와 재질이 같은 키끼리 한 번에 그린다.
	const groups = [...new Set(KEYS.map(({ wide: units, tone }) => `${units} ${tone === 'pink' ? 'loud' : ''}`))].map(
		(name) => {
			const keys = KEYS.map((key, index) => ({ ...key, index })).filter(
				(key) => `${key.wide} ${key.tone === 'pink' ? 'loud' : ''}` === name,
			);
			const [first] = keys;
			const geometry = keycap(first?.wide ?? 1);
			const pieces = keys.flatMap(({ index }) => [
				(index % ACROSS) / ACROSS,
				1 - (Math.floor(index / ACROSS) + 1) / down,
				1 / ACROSS,
				1 / down,
			]);

			geometry.setAttribute('aPiece', new InstancedBufferAttribute(new Float32Array(pieces), 4));

			const mesh = new InstancedMesh(geometry, first?.tone === 'pink' ? loud : caps, keys.length);

			mesh.frustumCulled = false;
			root.add(mesh);

			return { mesh, keys };
		},
	);

	/** 손이 쉬지 않는 동안 자판이 춤춘다. 혼자 칠 때(`self`)는 더 깊게 눌리고, 엔터는 타격에 맞춰 눌린다. */
	const press = (time: number, fury: number, self: number) => {
		const beat = Math.floor(time * 12);

		groups.forEach(({ mesh, keys }) => {
			keys.forEach(({ left, depth, row, index, text }, order) => {
				const often = (text ? 0.14 : 0.2) * Math.max(fury, self * 1.8);
				const hit = chance(beat * 3 + index * 17) < often ? 0.0045 + self * 0.002 : 0;

				dummy.position.set(left, REST + TILT.length * 0.0004 - row * 0.0004 - (text === '↵' ? impactAt(time) * 0.006 : hit), depth); // prettier-ignore
				dummy.rotation.x = TILT[row] ?? 0;
				dummy.updateMatrix();
				mesh.setMatrixAt(order, dummy.matrix);
			});
			mesh.instanceMatrix.needsUpdate = true;
		});
	};

	return { root, press };
};
