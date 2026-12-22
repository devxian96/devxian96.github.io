// 되풀이되는 구간에서 작은 칸의 폭이 변하는지 잰다. 변하면 사람이 깜박이는 것처럼 보인다.
// 열린 칸이 하나도 없는 순간도 찾는다. 있으면 쪽이 바뀔 때 빈 종이가 번쩍인다.
// 사용: bun .claude/skills/film-craft/scripts/panels.ts
import { FILM } from '@/constants/film';
import { shotAt } from '@/utils/film/shots';

const SPAN = FILM.duration - FILM.extraAt;
const OPENED = FILM.extraAt + 0.5;

for (const [label, aspect] of [
	['가로', 1.6],
	['세로', 0.5],
] as const) {
	const widths = new Set<string>();

	for (let time = OPENED; time < OPENED + SPAN * 3; time += 1 / 120) {
		const inset = shotAt(time, aspect).panels[1];

		widths.add(inset ? (inset.frame.right - inset.frame.left).toFixed(4) : '없음');
	}

	console.log(`${label}: ${widths.size === 1 ? '그대로' : '여닫힌다'} (${[...widths].slice(0, 5).join(', ')})`);

	let blank: number | undefined;

	for (let time = 0; time < FILM.duration && blank === undefined; time += 1 / 120) {
		const open = shotAt(time, aspect).panels.some(
			({ frame }) => frame.right - frame.left > 0.2 && frame.high - frame.low > 0.2,
		);

		if (!open) {
			blank = time;
		}
	}

	console.log(`${label}: ${blank === undefined ? '빈 종이 없음' : `${blank.toFixed(2)}초에 빈 종이`}`);

	if (widths.size !== 1 || blank !== undefined) {
		process.exitCode = 1;
	}
}
