import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import { clamp01, mix } from '@/utils/film/math';

/**
 * 거리 함수로 빚는 도구. 덩어리를 녹여 이은 뒤 한 번만 메시로 굽는다.
 * 공과 원통을 이어 붙이면 이음매가 보인다. 이렇게 하면 이음매가 없고, 움직이는 곳은 뼈로 구부린다.
 */

export type Field = (left: number, lift: number, depth: number) => number;
export type Spot = readonly [number, number, number];

/** `Math.hypot`은 몇 배 느리다. 굽는 동안 수백만 번 불린다. */
const span = (left: number, lift: number, depth: number) => Math.sqrt(left * left + lift * lift + depth * depth);

export const capsule = (from: Spot, to: Spot, thin: number, thick = thin): Field => {
	const [ax, ay, az] = from;
	const [bx, by, bz] = [to[0] - ax, to[1] - ay, to[2] - az];
	const long = bx * bx + by * by + bz * bz;

	return (left, lift, depth) => {
		const along = clamp01(((left - ax) * bx + (lift - ay) * by + (depth - az) * bz) / long);

		return span(left - ax - bx * along, lift - ay - by * along, depth - az - bz * along) - mix(thin, thick, along);
	};
};
export const egg = ([ax, ay, az]: Spot, [wide, tall, deep]: Spot): Field => {
	const least = Math.min(wide, tall, deep);

	return (left, lift, depth) => (span((left - ax) / wide, (lift - ay) / tall, (depth - az) / deep) - 1) * least;
};
/** 두 덩어리를 `soft`만큼 녹여 잇는다. */
export const melt = (one: number, two: number, soft: number) => {
	const share = clamp01(0.5 + (0.5 * (two - one)) / soft);

	return mix(two, one, share) - soft * share * (1 - share);
};

/** `two`를 파낸다. 파인 가장자리를 `soft`만큼 굴린다. */
export const carve = (one: number, two: number, soft: number) => -melt(-one, two, soft);

/** 거리를 한꺼번에 가늠하는 묶음의 한 변(칸). */
const BLOCK = 4;

/** 거리 함수를 메시로 굽는다(surface nets). 법선은 거리 함수의 기울기에서 바로 얻는다. */
export const bake = (field: Field, low: Spot, high: Spot, step: number) => {
	const [wide, tall, deep] = [0, 1, 2].map(
		(axis) => Math.ceil(((high[axis] ?? 0) - (low[axis] ?? 0)) / step) + 1,
	) as [number, number, number];
	const at = (left: number, lift: number, depth: number) => left + wide * (lift + tall * depth);
	const values = new Float32Array(wide * tall * deep).fill(1);
	const cells = new Int32Array(wide * tall * deep).fill(-1);
	const spots: number[] = [];
	const normals: number[] = [];
	const faces: number[] = [];

	const measure = (left: number, lift: number, depth: number) =>
		field(low[0] + left * step, low[1] + lift * step, low[2] + depth * step);

	/** 표면이 지날 수 있는 묶음의 첫 칸. */
	const close: Spot[] = [];
	/** 묶음 하나의 칸을 차례로 들른다. 끝에서 `spare`칸은 남긴다. */
	const visit = (
		[left, lift, depth]: Spot,
		spare: number,
		act: (column: number, row: number, layer: number) => void,
	) => {
		const [right, top, back] = [
			Math.min(left + BLOCK, wide - spare),
			Math.min(lift + BLOCK, tall - spare),
			Math.min(depth + BLOCK, deep - spare),
		];

		for (let k = depth; k < back; k += 1) {
			for (let j = lift; j < top; j += 1) {
				for (let i = left; i < right; i += 1) {
					act(i, j, k);
				}
			}
		}
	};

	// 한 묶음(4칸)의 가운데가 표면에서 멀면 안팎만 적고 넘어간다. 대부분의 칸이 여기서 끝난다.
	// 주름을 더한 식이 거리를 1.9배 넘게 부풀리면 표면을 건너뛰어 구멍이 난다.
	for (let k = 0; k < deep; k += BLOCK) {
		for (let j = 0; j < tall; j += BLOCK) {
			for (let i = 0; i < wide; i += BLOCK) {
				const middle = measure(i + BLOCK / 2, j + BLOCK / 2, k + BLOCK / 2);
				const block: Spot = [i, j, k];

				if (Math.abs(middle) <= step * BLOCK * 1.7) {
					close.push(block);
					visit(block, 0, (left, lift, depth) => {
						values[at(left, lift, depth)] = measure(left, lift, depth);
					});
				} else if (middle < 0) {
					visit(block, 0, (left, lift, depth) => {
						values[at(left, lift, depth)] = -1;
					});
				}
			}
		}
	}

	const corner = (left: number, lift: number, depth: number) => values[at(left, lift, depth)] ?? 1;

	close.forEach((block) => {
		visit(block, 1, (column, row, layer) => {
			// 여덟 귀퉁이가 모두 안쪽이거나 모두 바깥이면 표면이 지나지 않는다.
			const isInside = corner(column, row, layer) < 0;

			if (
				corner(column + 1, row, layer) < 0 === isInside &&
				corner(column, row + 1, layer) < 0 === isInside &&
				corner(column, row, layer + 1) < 0 === isInside &&
				corner(column + 1, row + 1, layer) < 0 === isInside &&
				corner(column + 1, row, layer + 1) < 0 === isInside &&
				corner(column, row + 1, layer + 1) < 0 === isInside &&
				corner(column + 1, row + 1, layer + 1) < 0 === isInside
			) {
				return;
			}

			const sum = [0, 0, 0];
			let hits = 0;
			const cross = (from: Spot, to: Spot) => {
				const one = corner(column + from[0], row + from[1], layer + from[2]);
				const two = corner(column + to[0], row + to[1], layer + to[2]);

				if (one < 0 !== two < 0) {
					const share = one / (one - two);

					from.forEach((value, axis) => {
						sum[axis] = (sum[axis] ?? 0) + mix(value, to[axis] ?? 0, share);
					});
					hits += 1;
				}
			};

			[0, 1].forEach((one) => {
				[0, 1].forEach((two) => {
					cross([0, one, two], [1, one, two]);
					cross([one, 0, two], [one, 1, two]);
					cross([one, two, 0], [one, two, 1]);
				});
			});

			if (hits > 0) {
				const [left, lift, depth] = [
					low[0] + (column + (sum[0] ?? 0) / hits) * step,
					low[1] + (row + (sum[1] ?? 0) / hits) * step,
					low[2] + (layer + (sum[2] ?? 0) / hits) * step,
				];
				const tiny = step * 0.6;
				// 정사면체 네 귀퉁이만 재서 기울기를 얻는다. 여섯 번 재는 것과 결과가 같다.
				const [one, two, three, four] = [
					field(left + tiny, lift - tiny, depth - tiny),
					field(left - tiny, lift - tiny, depth + tiny),
					field(left - tiny, lift + tiny, depth - tiny),
					field(left + tiny, lift + tiny, depth + tiny),
				] as const;
				const slope = [one - two - three + four, three - one - two + four, two - one - three + four];
				const size = Math.hypot(...slope) || 1;

				cells[at(column, row, layer)] = spots.length / 3;
				spots.push(left, lift, depth);
				normals.push(...slope.map((value) => value / size));
			}
		});
	});

	const quad = (...around: [number, number, number, number]) => {
		const [one, two, three, four] = around.map((cell) => cells[cell] ?? -1) as [number, number, number, number];

		if (Math.min(one, two, three, four) >= 0) {
			faces.push(one, two, three, one, three, four);
		}
	};

	close.forEach((block) => {
		visit(block, 1, (column, row, layer) => {
			if (column > 0 && row > 0 && layer > 0) {
				const inside = corner(column, row, layer) < 0;

				if (inside !== corner(column + 1, row, layer) < 0) {
					quad(
						at(column, row - 1, layer - 1),
						at(column, row, layer - 1),
						at(column, row, layer),
						at(column, row - 1, layer),
					);
				}

				if (inside !== corner(column, row + 1, layer) < 0) {
					quad(
						at(column - 1, row, layer - 1),
						at(column, row, layer - 1),
						at(column, row, layer),
						at(column - 1, row, layer),
					);
				}

				if (inside !== corner(column, row, layer + 1) < 0) {
					quad(
						at(column - 1, row - 1, layer),
						at(column, row - 1, layer),
						at(column, row, layer),
						at(column - 1, row, layer),
					);
				}
			}
		});
	});

	const geometry = new BufferGeometry();

	geometry.setAttribute('position', new Float32BufferAttribute(spots, 3));
	geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
	geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((spots.length / 3) * 2), 2));
	geometry.setIndex(faces);

	return geometry;
};

/** 정점마다 어느 뼈를 얼마나 따를지 정한다. `pick`은 뼈 넷의 [번호, 몫]을 돌려준다. */
export const weigh = (geometry: BufferGeometry, pick: (spot: Spot) => readonly (readonly [number, number])[]) => {
	const spots = geometry.getAttribute('position');
	const bones = new Uint16Array(spots.count * 4);
	const shares = new Float32Array(spots.count * 4);

	for (let i = 0; i < spots.count; i += 1) {
		pick([spots.getX(i), spots.getY(i), spots.getZ(i)]).forEach(([bone, share], slot) => {
			bones[i * 4 + slot] = bone;
			shares[i * 4 + slot] = share;
		});
	}

	geometry.setAttribute('skinIndex', new Uint16BufferAttribute(bones, 4));
	geometry.setAttribute('skinWeight', new Float32BufferAttribute(shares, 4));

	return geometry;
};
