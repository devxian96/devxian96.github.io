// 되풀이되는 구간에서 작은 칸의 폭이 변하는지 잰다. 변하면 사람이 깜박이는 것처럼 보인다.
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

	if (widths.size !== 1) {
		process.exitCode = 1;
	}
}
