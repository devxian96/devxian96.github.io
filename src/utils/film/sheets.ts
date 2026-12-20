import { CanvasTexture, Mesh, PlaneGeometry, RepeatWrapping } from 'three';
import type { Object3D } from 'three';
import { ink } from '@/utils/film/ink';

/** 글자와 화면 그림. 전부 canvas 2D로 그려 텍스처로 쓴다. 글꼴은 useFilm이 먼저 불러 둔다. */

const DISPLAY = '700 150px Cafe24Ssurround, sans-serif';
const MONO = 'ui-monospace, Menlo, Consolas, monospace';

export const paper = (width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) => {
	const canvas = document.createElement('canvas');
	const context = canvas.getContext('2d');

	canvas.width = width;
	canvas.height = height;

	if (context) {
		draw(context);
	}

	const texture = new CanvasTexture(canvas);

	texture.anisotropy = 8;

	return texture;
};

/** 간판과 효과음. 줄은 `\n`으로 나눈다. `tall`은 한 줄의 높이, `most`는 넘지 않을 너비다. */
export const lettering = (text: string, tall: number, fill: string, edge = '#0b0820', most = Infinity) => {
	const lines = text.split('\n');
	const probe = document.createElement('canvas').getContext('2d');

	if (probe) {
		probe.font = DISPLAY;
	}

	const width = Math.ceil(Math.max(...lines.map((line) => probe?.measureText(line).width ?? 1)) + 70);
	const height = lines.length * 170 + 40;
	const map = paper(width, height, (context) => {
		context.font = DISPLAY;
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.lineJoin = 'round';
		context.lineWidth = 34;
		context.strokeStyle = edge;
		context.fillStyle = fill;
		lines.forEach((line, index) => context.strokeText(line, width / 2, 105 + index * 170));
		lines.forEach((line, index) => context.fillText(line, width / 2, 105 + index * 170));
	});
	const scale = Math.min((tall * lines.length) / height, most / width);

	return new Mesh(new PlaneGeometry(width * scale, height * scale), ink('#ffffff', { glow: 1, map }));
};

/** 글자가 어느 칸에서 찍히든 그 카메라를 마주 보게 한다. 기울기는 `userData.tilt`로 나중에 바꿀 수 있다. */
export const facing = <Shape extends Object3D>(mesh: Shape, tilt = 0): Shape => {
	mesh.userData.tilt = tilt;
	mesh.onBeforeRender = (_renderer, _scene, camera) => {
		mesh.quaternion.copy(camera.quaternion);
		mesh.rotateZ(Number(mesh.userData.tilt));
		mesh.updateMatrixWorld();
	};

	return mesh;
};

const CODE = [
	"import { need } from './world';",
	'',
	'const found = search(need);',
	'',
	'if (!found) {',
	'  const idea = sketch(need);',
	'  while (!idea.works) {',
	'    idea.fix();',
	'  }',
	'  ship(idea);',
	'}',
	'',
	'export default make;',
	'',
];

/** 위아래로 이어지는 코드. 모니터와 안경에 흐른다. */
export const codeSheet = () => {
	const texture = paper(1024, 1024, (context) => {
		context.fillStyle = '#0a1238';
		context.fillRect(0, 0, 1024, 1024);
		context.font = `700 46px ${MONO}`;
		context.textBaseline = 'top';
		Array.from({ length: 18 }, (_, index) => CODE[index % CODE.length] ?? '').forEach((line, index) => {
			const high = index * 56.9 + 6;

			context.fillStyle = '#3c4f9a';
			context.fillText(String(index + 1).padStart(2, ' '), 20, high);
			context.fillStyle = ['#7df0ff', '#ffe08a', '#ff6fa3', '#f6f2e4'][(index * 7) % 4] ?? '#ffffff';
			context.fillText(line, 120, high);
		});
	});

	texture.wrapT = RepeatWrapping;

	return texture;
};

/** 모니터 한가득 한마디. */
export const noticeSheet = (line: string, note: string, fill: string, back: string) =>
	paper(1024, 576, (context) => {
		context.fillStyle = back;
		context.fillRect(0, 0, 1024, 576);
		context.fillStyle = fill;
		context.font = `700 44px ${MONO}`;
		context.fillText(note, 80, 130);
		context.font = DISPLAY;
		context.fillText(line, 72, 350);
	});
