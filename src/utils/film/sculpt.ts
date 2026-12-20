import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import { clamp01, mix } from '@/utils/film/math';

/**
 * 거리 함수로 빚는 도구. 덩어리를 녹여 이은 뒤 한 번만 메시로 굽는다.
 * 공과 원통을 이어 붙이면 이음매가 보인다. 이렇게 하면 이음매가 없고, 움직이는 곳은 뼈로 구부린다.
 */

export type Field = (left: number, lift: number, depth: number) => number;
export type Spot = readonly [number, number, number];

export const capsule = (from: Spot, to: Spot, thin: number, thick = thin): Field => {
	const [ax, ay, az] = from;
	const [bx, by, bz] = [to[0] - ax, to[1] - ay, to[2] - az];
	const long = bx * bx + by * by + bz * bz;

	return (left, lift, depth) => {
		const along = clamp01(((left - ax) * bx + (lift - ay) * by + (depth - az) * bz) / long);

		return (
			Math.hypot(left - ax - bx * along, lift - ay - by * along, depth - az - bz * along) -
			mix(thin, thick, along)
		);
	};
};
export const egg = (at: Spot, size: Spot): Field => {
	const least = Math.min(...size);

	return (left, lift, depth) =>
		(Math.hypot((left - at[0]) / size[0], (lift - at[1]) / size[1], (depth - at[2]) / size[2]) - 1) * least;
};
/** 두 덩어리를 `soft`만큼 녹여 잇는다. */
export const melt = (one: number, two: number, soft: number) => {
	const share = clamp01(0.5 + (0.5 * (two - one)) / soft);

	return mix(two, one, share) - soft * share * (1 - share);
};

/** 거리 함수를 메시로 굽는다(surface nets). 법선은 거리 함수의 기울기에서 바로 얻는다. */
export const bake = (field: Field, low: Spot, high: Spot, step: number) => {
	const [wide, tall, deep] = [0, 1, 2].map(
		(axis) => Math.ceil(((high[axis] ?? 0) - (low[axis] ?? 0)) / step) + 1,
	) as [number, number, number];
	const at = (left: number, lift: number, depth: number) => left + wide * (lift + tall * depth);
	const values = new Float32Array(wide * tall * deep);
	const cells = new Int32Array(wide * tall * deep).fill(-1);
	const spots: number[] = [];
	const normals: number[] = [];
	const faces: number[] = [];

	for (let k = 0; k < deep; k += 1) {
		for (let j = 0; j < tall; j += 1) {
			for (let i = 0; i < wide; i += 1) {
				values[at(i, j, k)] = field(low[0] + i * step, low[1] + j * step, low[2] + k * step);
			}
		}
	}

	const corner = (left: number, lift: number, depth: number) => values[at(left, lift, depth)] ?? 1;

	for (let k = 0; k < deep - 1; k += 1) {
		for (let j = 0; j < tall - 1; j += 1) {
			for (let i = 0; i < wide - 1; i += 1) {
				// 표면에서 먼 칸은 건너뛴다. 거리 함수라 한 귀퉁이만 봐도 알 수 있다.
				if (Math.abs(corner(i, j, k)) > step * 2.5) {
					continue;
				}

				const sum = [0, 0, 0];
				let hits = 0;
				const cross = (from: Spot, to: Spot) => {
					const one = corner(i + from[0], j + from[1], k + from[2]);
					const two = corner(i + to[0], j + to[1], k + to[2]);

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
						low[0] + (i + (sum[0] ?? 0) / hits) * step,
						low[1] + (j + (sum[1] ?? 0) / hits) * step,
						low[2] + (k + (sum[2] ?? 0) / hits) * step,
					];
					const tiny = step * 0.6;
					const slope = [
						field(left + tiny, lift, depth) - field(left - tiny, lift, depth),
						field(left, lift + tiny, depth) - field(left, lift - tiny, depth),
						field(left, lift, depth + tiny) - field(left, lift, depth - tiny),
					];
					const size = Math.hypot(...slope) || 1;

					cells[at(i, j, k)] = spots.length / 3;
					spots.push(left, lift, depth);
					normals.push(...slope.map((value) => value / size));
				}
			}
		}
	}

	const quad = (...around: [number, number, number, number]) => {
		const [one, two, three, four] = around.map((cell) => cells[cell] ?? -1) as [number, number, number, number];

		if (Math.min(one, two, three, four) >= 0) {
			faces.push(one, two, three, one, three, four);
		}
	};

	for (let k = 1; k < deep - 1; k += 1) {
		for (let j = 1; j < tall - 1; j += 1) {
			for (let i = 1; i < wide - 1; i += 1) {
				const inside = corner(i, j, k) < 0;

				if (inside !== corner(i + 1, j, k) < 0) {
					quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
				}

				if (inside !== corner(i, j + 1, k) < 0) {
					quad(at(i - 1, j, k - 1), at(i, j, k - 1), at(i, j, k), at(i - 1, j, k));
				}

				if (inside !== corner(i, j, k + 1) < 0) {
					quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
				}
			}
		}
	}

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
