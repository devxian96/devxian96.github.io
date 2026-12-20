/** 홈 영화 장면이 함께 쓰는 시간 함수. 전부 시각을 받아 값을 돌려주는 순수 함수다. */

export const TAU = Math.PI * 2;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** 같은 순번에는 늘 같은 값(0~1). 무작위처럼 보이지만 어느 시각으로 건너뛰어도 그대로다. */
export const chance = (seed: number) => {
	const value = Math.sin(seed * 91.7 + 12.9) * 43758.5453;

	return value - Math.floor(value);
};
/** `from`에서 0, `length`초 뒤에 1. */
export const ramp = (time: number, from: number, length: number) => clamp01((time - from) / length);
export const smooth = (value: number) => value * value * (3 - 2 * value);
export const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
/** 목표를 살짝 지나쳤다 돌아오는 커브. 솟아오르는 물체에 쓴다. */
export const backOut = (value: number) => 1 + 2.70158 * (value - 1) ** 3 + 1.70158 * (value - 1) ** 2;
/** 0에서 솟았다가 0으로 돌아오는 한 번의 들썩임. */
export const pulse = (time: number, from: number, length: number) => Math.sin(Math.PI * ramp(time, from, length));

/** [시각, 값] 표의 이웃한 두 줄 사이를 부드럽게 잇는다. 표 밖에서는 첫 값과 끝 값에 머문다. */
export const track = (keys: readonly (readonly [number, number])[], time: number) => {
	const next = keys.findIndex((key) => key[0] > time);
	const to = keys[next < 0 ? keys.length - 1 : next];
	const from = keys[Math.max(next < 0 ? keys.length - 1 : next - 1, 0)];

	if (!from || !to) {
		return 0;
	}

	return mix(from[1], to[1], smooth(ramp(time, from[0], Math.max(to[0] - from[0], 0.001))));
};
