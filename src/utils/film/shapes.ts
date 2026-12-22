import { CylinderGeometry, LatheGeometry, Vector2 } from 'three';
import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 소품을 깎는 도구. 맨 상자와 원기둥 대신 모서리를 굴리고, 자잘한 부품을 한 덩어리로 묶는다. */

/** 같은 재질의 부품을 한 메시로 묶는다. 부품이 늘어도 그리는 횟수는 그대로다. */
export const fuse = (...parts: readonly BufferGeometry[]) =>
	// 작은 소품이 뭉개지지 않게 같은 점만 합친다.
	mergeVertices(mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part))), 1e-6);

/** 모서리를 굴린 상자. */
export const slab = (wide: number, tall: number, deep: number, round = Math.min(wide, tall, deep) * 0.2) =>
	new RoundedBoxGeometry(wide, tall, deep, 2, round) as BufferGeometry;

/** 위가 좁은 네모 기둥. 자판과 받침에 쓴다. */
export const wedge = (wide: number, tall: number, deep: number, narrow = 0.74) => {
	const shape = new CylinderGeometry(narrow * Math.SQRT1_2, Math.SQRT1_2, 1, 4)
		.rotateY(Math.PI / 4)
		.scale(wide, tall, deep)
		.toNonIndexed();

	shape.computeVertexNormals();

	return shape;
};

/** 옆모습 [반지름, 높이]를 돌려 깎는다. */
export const turned = (profile: readonly (readonly [number, number])[], sides = 28) =>
	new LatheGeometry(
		profile.map(([wide, lift]) => new Vector2(wide, lift)),
		sides,
	) as BufferGeometry;

/** 골이 진 시보리. y축을 감싼다. */
export const ribbed = (radius: number, tall: number, ribs = 18) => {
	const shape = new CylinderGeometry(radius, radius, tall, ribs * 4, 4, true);
	const spots = shape.getAttribute('position');

	for (let i = 0; i < spots.count; i += 1) {
		const [left, lift, depth] = [spots.getX(i), spots.getY(i), spots.getZ(i)];
		const bulge = 1 + Math.cos(Math.atan2(depth, left) * ribs) * 0.016 - (Math.abs(lift) / tall) ** 2 * 0.2;

		spots.setXYZ(i, left * bulge, lift, depth * bulge);
	}

	shape.computeVertexNormals();

	return shape;
};
