import { Mesh, PlaneGeometry } from 'three';
import { WORKS } from '@/constants/works';
import { ink } from '@/utils/film/ink';
import { paper } from '@/utils/film/sheets';

/** 방에 붙은 인쇄물. 포스터 셋은 마지막 빈 땅에 솟는 셋(extras.ts)을 미리 보여 준다. */

type Pen = CanvasRenderingContext2D;

const INK = '#0b0820';
const CREAM = '#f4ead6';
const PINK = '#ff2d78';
const YELLOW = '#ffd23f';
const SKY = '#2f6df0';

const disc = (pen: Pen, left: number, top: number, radius: number, fill: string) => {
	pen.beginPath();
	pen.arc(left, top, radius, 0, Math.PI * 2);
	pen.fillStyle = fill;
	pen.fill();
	pen.stroke();
};

const shape = (pen: Pen, spots: readonly (readonly [number, number])[], fill: string) => {
	pen.beginPath();
	spots.forEach(([left, top]) => pen.lineTo(left, top));
	pen.closePath();
	pen.fillStyle = fill;
	pen.fill();
	pen.stroke();
};

const rocket = (pen: Pen) => {
	shape(pen, [[170, 400], [120, 500], [190, 470]], PINK); // prettier-ignore
	shape(pen, [[310, 400], [360, 500], [290, 470]], PINK); // prettier-ignore
	shape(pen, [[205, 480], [240, 580], [275, 480]], YELLOW); // prettier-ignore
	pen.beginPath();
	pen.moveTo(240, 90);
	pen.quadraticCurveTo(350, 260, 300, 480);
	pen.lineTo(180, 480);
	pen.quadraticCurveTo(130, 260, 240, 90);
	pen.fillStyle = CREAM;
	pen.fill();
	pen.stroke();
	disc(pen, 240, 280, 38, SKY);
};

const wheel = (pen: Pen) => {
	shape(pen, [[240, 290], [130, 570], [350, 570]], SKY); // prettier-ignore
	pen.beginPath();
	pen.arc(240, 290, 165, 0, Math.PI * 2);
	pen.stroke();

	for (let i = 0; i < 8; i += 1) {
		const turn = (i / 8) * Math.PI * 2;
		const [left, top] = [240 + Math.cos(turn) * 165, 290 + Math.sin(turn) * 165];

		pen.beginPath();
		pen.moveTo(240, 290);
		pen.lineTo(left, top);
		pen.stroke();
		disc(pen, left, top, 26, i % 2 ? PINK : CREAM);
	}
};

const giant = (pen: Pen) => {
	shape(pen, [[130, 250], [140, 110], [235, 190]], INK); // prettier-ignore
	shape(pen, [[350, 250], [340, 110], [245, 190]], INK); // prettier-ignore
	disc(pen, 240, 290, 130, INK);
	shape(pen, [[150, 400], [110, 600], [370, 600], [330, 400]], INK); // prettier-ignore
	disc(pen, 190, 280, 34, YELLOW);
	disc(pen, 290, 280, 34, YELLOW);
	pen.fillStyle = INK;
	pen.fillRect(185, 252, 10, 56);
	pen.fillRect(285, 252, 10, 56);
	disc(pen, 240, 330, 10, PINK);
};

const POSTERS = {
	rocket: { draw: rocket, back: '#ff7a3d', title: '언젠가' },
	wheel: { draw: wheel, back: YELLOW, title: '주말엔' },
	giant: { draw: giant, back: PINK, title: '야옹' },
} as const;

/** 벽 포스터. 가로 0.62m다. */
export const poster = (name: keyof typeof POSTERS) => {
	const { draw, back, title } = POSTERS[name];
	const map = paper(480, 680, (pen) => {
		pen.fillStyle = CREAM;
		pen.fillRect(0, 0, 480, 680);
		pen.fillStyle = back;
		pen.fillRect(22, 22, 436, 636);
		pen.lineWidth = 9;
		pen.lineJoin = 'round';
		pen.strokeStyle = INK;
		draw(pen);
		pen.font = '700 62px Cafe24Ssurround, sans-serif';
		pen.textAlign = 'center';
		pen.fillStyle = CREAM;
		pen.strokeText(title, 240, 645);
		pen.fillText(title, 240, 645);
	});

	return new Mesh(new PlaneGeometry(0.62, 0.878), ink('#ffffff', { map, glow: 0.6 }));
};

/** 붙임쪽지. 한 변이 6cm다. */
export const memo = (text: string, fill: string) => {
	const map = paper(160, 160, (pen) => {
		pen.fillStyle = fill;
		pen.fillRect(0, 0, 160, 160);
		pen.fillStyle = INK;
		pen.font = '700 44px Cafe24Ssurround, sans-serif';
		pen.textAlign = 'center';
		text.split('\n').forEach((line, index, lines) =>
			pen.fillText(line, 80, 96 + (index - (lines.length - 1) / 2) * 52),
		);
	});

	return new Mesh(new PlaneGeometry(0.06, 0.06), ink('#ffffff', { map, glow: 0.45 }));
};

/** 왼쪽 벽의 화이트보드. 없는 것에서 만드는 것까지 화살표로 이어 둔 계획이다. */
export const whiteboard = () => {
	const map = paper(1024, 680, (pen) => {
		pen.fillStyle = CREAM;
		pen.fillRect(0, 0, 1024, 680);
		pen.lineWidth = 8;
		pen.strokeStyle = INK;
		pen.font = '700 54px Cafe24Ssurround, sans-serif';
		pen.textAlign = 'center';
		['찾기', '없음', '만들기'].forEach((text, index) => {
			const left = 60 + index * 325;

			pen.strokeRect(left, 110, 250, 130);
			pen.fillStyle = index === 2 ? PINK : INK;
			pen.fillText(text, left + 125, 194);

			if (index < 2) {
				shape(pen, [[left + 265, 160], [left + 265, 190], [left + 310, 175]], SKY); // prettier-ignore
			}
		});
		pen.strokeStyle = SKY;
		pen.beginPath();
		[420, 520, 470, 560, 380, 440, 330].forEach((top, index) => pen.lineTo(90 + index * 140, top));
		pen.stroke();
		pen.fillStyle = PINK;
		pen.fillText('왜 되지?', 800, 600);
	});

	return new Mesh(new PlaneGeometry(1.5, 1), ink('#ffffff', { map, glow: 0.15 }));
};

/** 코드 화면 위에 얹는 편집기 테두리. 가운데는 비어 있어 흐르는 코드가 비친다. */
export const editor = () => {
	const map = paper(1024, 576, (pen) => {
		pen.fillStyle = '#1b2560';
		pen.fillRect(0, 0, 1024, 44);
		pen.fillStyle = '#0a1238';
		pen.fillRect(100, 8, 190, 36);
		[PINK, YELLOW, '#3ddc97'].forEach((fill, index) => {
			pen.beginPath();
			pen.arc(26 + index * 26, 22, 8, 0, Math.PI * 2);
			pen.fillStyle = fill;
			pen.fill();
		});
		pen.font = '22px ui-monospace, Menlo, Consolas, monospace';
		pen.fillStyle = CREAM;
		pen.fillText('make.ts', 124, 34);

		// 오른쪽에는 파일 목록. 이름은 실제로 만든 도구다.
		pen.fillStyle = '#131b4d';
		pen.fillRect(744, 44, 280, 412);
		WORKS.forEach(({ name }, index) => {
			pen.fillStyle = index === 1 ? '#2a3680' : '#131b4d';
			pen.fillRect(752, 66 + index * 46, 264, 38);
			pen.fillStyle = index === 1 ? YELLOW : '#b9c6ff';
			pen.fillText(name.slice(0, 18), 766, 92 + index * 46);
		});

		// 아래에는 터미널.
		pen.fillStyle = '#070b26';
		pen.fillRect(0, 456, 1024, 120);
		pen.fillStyle = '#3ddc97';
		pen.fillText('$ bun run build', 24, 496);
		pen.fillStyle = CREAM;
		pen.fillText(`${WORKS.length} built, 0 found elsewhere`, 24, 530);
		pen.fillStyle = PINK;
		pen.fillRect(0, 560, 1024, 16);
	});
	const mesh = new Mesh(new PlaneGeometry(0.86, 0.484), ink('#ffffff', { glow: 1, map }));

	mesh.position.z = 0.002;

	return mesh;
};
