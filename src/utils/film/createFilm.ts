import {
	InstancedMesh,
	Mesh,
	PerspectiveCamera,
	Scene,
	ShaderMaterial,
	SkinnedMesh,
	SphereGeometry,
	Texture,
	WebGLRenderer,
} from 'three';
import type { Object3D } from 'three';
import { FILM } from '@/constants/film';
import { buildCity } from '@/utils/film/city';
import { applyPalette, createPress, ink } from '@/utils/film/ink';
import { ramp } from '@/utils/film/math';
import { buildRoom } from '@/utils/film/room';
import { shotAt } from '@/utils/film/shots';
import { flashAt, impactAt } from '@/utils/film/story';

/** 인물과 물건은 초당 12번만 움직인다(on twos). 카메라는 매끄럽게 흐른다. */
const POSE_RATE = 12;

/**
 * 홈 영화의 3D 장면. 박자는 story.ts, 편집은 shots.ts, 방과 도시는 room.ts·city.ts, 청년은 coder.ts,
 * 망점과 외곽선은 ink.ts가 맡고 여기서는 한 쪽을 칸마다 찍어 인쇄한다.
 *
 * `render(time)`이 전부다. 내부에 흐르는 시계가 없고 모든 물체의 자세를 그 시각에서 다시 계산한다.
 * 그래서 탐색 바로 건너뛰어도, 거꾸로 돌려도 같은 그림이 나온다. 새 움직임도 이 규칙을 지켜야 한다.
 *
 * `onChange`는 그림을 다시 그려야 할 때 불린다. 멈춘 화면에서 텍스처가 늦게 도착하는 경우다.
 */
export const createFilm = (canvas: HTMLCanvasElement, onChange: () => void) => {
	const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
	const press = createPress(renderer);
	const scene = new Scene();
	const camera = new PerspectiveCamera(40, 1, 0.03, 900);
	const sky = new Mesh(new SphereGeometry(600, 32, 24), ink('#000000', { kind: 'SKY' }));
	const room = buildRoom();
	const city = buildCity(onChange);
	/** 동작 줄이기를 켠 사람에게는 흔들림, 속도선, 번쩍임을 뺀다. 이야기는 그대로 흐른다. */
	const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
	let aspect = 1;
	let ratio = Math.min(devicePixelRatio, 1.75);
	let isShaded = true;

	sky.frustumCulled = false;
	scene.add(sky, room.root, city.root);

	const render = (time: number) => {
		const shot = shotAt(time, aspect);
		const impact = calm ? 0 : impactAt(time);

		room.pose(Math.floor(time * POSE_RATE) / POSE_RATE);
		city.pose(time);
		press.begin();
		shot.panels.forEach(({ palette, frame, camera: spot, lens, roll, alone, tall }) => {
			const [left = 0, lift = 0, depth = 0, toLeft = 0, toLift = 0, toDepth = 0] = spot;
			const shape = ((frame.right - frame.left) / Math.max(frame.high - frame.low, 0.001)) * aspect;
			const half = Math.tan((lens * Math.PI) / 360);
			// 흔들림은 피사체까지의 거리에 맞춘다. 손 클로즈업과 도시 전경이 같은 세기로 흔들려 보인다.
			const near = Math.hypot(left - toLeft, lift - toLift, depth - toDepth);
			const shake = impact * near * 0.02;

			applyPalette(palette);
			camera.fov = (Math.atan(shape >= 1 ? half : Math.min((half * 0.86) / shape, 1.2)) * 360) / Math.PI;
			camera.position.set(
				left + Math.sin(time * 71) * shake + Math.sin(time * 0.8) * near * 0.004,
				lift + Math.sin(time * 83 + 1) * shake + Math.sin(time * 1.1) * near * 0.003,
				depth,
			);
			camera.lookAt(toLeft, toLift, toDepth);
			camera.rotateZ(roll);
			sky.position.copy(camera.position);

			// 자막이 가로 화면에서는 왼쪽에, 세로 화면에서는 아래쪽에 놓인다. 칸이 하나일 때만 그림을 반대로 민다.
			if (!alone) {
				camera.clearViewOffset();
			} else if (aspect >= 1) {
				camera.setViewOffset(1, 1, -0.12, 0, 1, 1);
			} else {
				camera.setViewOffset(1, 1, tall[0], tall[1], 1, 1);
			}

			// 방 안의 빛은 도시에, 바깥의 빛은 방에 닿지 않는다. 그림자를 찍을 때 반대쪽을 뺀다.
			const isInside = palette.range < 10;

			if (isShaded) {
				city.root.visible = !isInside;
				room.root.visible = isInside;
				press.cast(scene, camera, isInside);
				city.root.visible = true;
				room.root.visible = true;
			}

			press.panel(scene, camera, frame, shot.skew);
		});
		press.print({
			time,
			skew: shot.skew,
			shift: 1.6 + impact * 9,
			rush: calm ? 0 : Math.min(1, shot.rush + impact * 0.75),
			flash: calm ? 0 : flashAt(time),
			fade: ramp(time, 0, 0.8),
			gutter: time >= FILM.outAt && time < FILM.restartAt ? '#05040c' : '#f4ead6',
		});
	};

	const resize = () => {
		const width = canvas.clientWidth || 1;
		const height = canvas.clientHeight || 1;

		aspect = width / height;
		renderer.setPixelRatio(ratio);
		renderer.setSize(width, height, false);
		press.resize(width, height, ratio);
	};

	/** 프레임이 밀리는 기기에서 해상도를 한 단계 낮춘다. 바닥까지 낮춰도 밀리면 그림자를 끈다. */
	const relax = () => {
		if (ratio > 0.7) {
			ratio = Math.max(ratio * 0.8, 0.7);
			resize();
		} else if (isShaded) {
			isShaded = false;
			press.plain();
		}
	};

	const dispose = () => {
		scene.traverse((node: Object3D) => {
			if (node instanceof Mesh) {
				node.geometry.dispose();
				[node.material].flat().forEach((material) => {
					if (material instanceof ShaderMaterial) {
						const map: unknown = material.uniforms.uMap?.value;

						if (map instanceof Texture) {
							map.dispose();
						}

						material.dispose();
					}
				});
			}

			if (node instanceof SkinnedMesh) {
				node.skeleton.dispose();
			}

			if (node instanceof InstancedMesh) {
				node.dispose();
			}
		});
		press.dispose();
		renderer.dispose();
	};

	resize();

	return { render, resize, relax, dispose };
};

export type Film = ReturnType<typeof createFilm>;
