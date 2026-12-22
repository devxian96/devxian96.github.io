import {
	Color,
	DepthTexture,
	DoubleSide,
	GLSL3,
	HalfFloatType,
	Matrix4,
	Mesh,
	NearestFilter,
	OrthographicCamera,
	PerspectiveCamera,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	Vector2,
	Vector3,
	Vector4,
	WebGLRenderTarget,
} from 'three';
import type { Texture, WebGLRenderer } from 'three';

/**
 * 그래픽 노블 인쇄기. 빛을 부드럽게 계산하지 않고 그림자·바탕·하이라이트 세 단으로 끊고, 사이를 망점으로 채운다.
 * 그 위에 잉크 외곽선, 어긋난 인쇄 색, 칸 나누기, 종이 결을 얹는다.
 *
 * 색은 인쇄 잉크처럼 적은 값 그대로 화면에 나간다(톤 매핑과 색 공간 변환을 거치지 않는다).
 */

export const raw = (hex: string) => new Color(hex).convertLinearToSRGB();

/** 칸마다 바꿔 끼우는 빛과 색. */
export interface Palette {
	/** 그림자 잉크. */
	shade: string;
	/** 하이라이트. */
	lit: string;
	/** 뒤에서 치는 윤곽 빛. */
	rim: string;
	skyTop: string;
	skyLow: string;
	/** 주광의 자리와 세기. */
	key: readonly [number, number, number];
	power: number;
	/** 주광이 닿는 거리. 작을수록 빨리 어두워진다. */
	range: number;
	fill: number;
}

const shared = {
	uShade: { value: new Color() },
	uLit: { value: new Color() },
	uRim: { value: new Color() },
	uSkyTop: { value: new Color() },
	uSkyLow: { value: new Color() },
	uKey: { value: new Vector3() },
	uPower: { value: 1 },
	uRange: { value: 1 },
	uFill: { value: 0 },
	uDot: { value: 8 },
	/** 도시에서 불이 켜진 창의 비율과, 건물이 솟은 정도. */
	uWindows: { value: 0 },
	uGrow: { value: 0 },
	/** 주광에서 본 깊이. 여기에 가려진 자리가 그림자다. */
	uShadow: { value: null as Texture | null },
	uShadowView: { value: new Matrix4() },
	/** 표면에서 띄워 재는 거리. 자기 그림자가 얼룩지지 않게 한다. */
	uShadowLift: { value: 0 },
	/** 그림자 속에 남는 주광. */
	uShadowLeft: { value: 1 },
	/** 1이면 그림자용 깊이만 찍는 중이다. */
	uCast: { value: 0 },
};

export const city = { windows: shared.uWindows, grow: shared.uGrow };

const VERTEX = `
	out vec3 vWorld;
	out vec3 vNormal2;
	out vec3 vView;
	out vec2 vUv2;
	uniform float uGrow;
	#ifdef RISING
		// [색 씨앗, 솟는 차례, 종류].
		in vec3 aTower;
		flat out vec3 vTower;
		flat out vec3 vSize;
		out vec3 vPlace;
	#endif
	#ifdef TOWER
		in vec3 aSize;
	#endif
	#ifdef PIECES
		in vec4 aPiece;
	#endif
	#include <skinning_pars_vertex>
	void main() {
		vec3 spot = position;
		vec3 objectNormal = normal;
		#ifdef USE_SKINNING
			vec3 transformed = position;
			#include <skinbase_vertex>
			#include <skinnormal_vertex>
			#include <skinning_vertex>
			spot = transformed;
		#endif
		mat4 placed = modelMatrix;
		#ifdef USE_INSTANCING
			placed = modelMatrix * instanceMatrix;
		#endif
		#ifdef RISING
			float rise = clamp((uGrow - aTower.y) * 8.0, 0.0, 1.0);
			// 밑이 음수인 pow는 GPU마다 값이 달라 곱으로 쓴다.
			float ease = rise - 1.0;
			float over = 1.0 + (2.7 * ease + 1.7) * ease * ease;
			vTower = aTower;
			#ifdef TOWER
				vSize = aSize;
			#else
				vSize = vec3(length(placed[0].xyz), length(placed[1].xyz), length(placed[2].xyz));
			#endif
			// 건물 발치에서 잰 자리. 솟는 동안 창과 발코니가 함께 눌렸다 펴진다.
			vPlace = position * vSize + vec3(0.0, vSize.y * 0.5, 0.0);
			// 아직 솟지 않은 건물은 점으로 접어 바닥에 윤곽선을 남기지 않는다.
			spot *= step(0.001, rise);
		#endif
		vec4 world = placed * vec4(spot, 1.0);
		#ifdef RISING
			world.y = (world.y + 24.0) * over - 24.0;
		#endif
		vec4 eye = viewMatrix * world;
		vWorld = world.xyz;
		vNormal2 = normalize(mat3(placed) * objectNormal);
		vView = eye.xyz;
		vUv2 = uv;
		#ifdef PIECES
			vUv2 = aPiece.xy + uv * aPiece.zw;
		#endif
		gl_Position = projectionMatrix * eye;
	}
`;

const FRAGMENT = `
	in vec3 vWorld;
	in vec3 vNormal2;
	in vec3 vView;
	in vec2 vUv2;
	#ifdef RISING
		flat in vec3 vTower;
		flat in vec3 vSize;
		in vec3 vPlace;
	#endif
	layout(location = 0) out vec4 outColor;
	layout(location = 1) out vec4 outInfo;
	uniform vec3 uBase, uShade, uLit, uRim, uSkyTop, uSkyLow, uKey;
	uniform float uPower, uRange, uFill, uDot, uGlow, uGloss, uBlank, uId, uWindows, uGrow, uAlpha;
	#ifdef PICTURE
		uniform sampler2D uMap;
		uniform vec4 uCrop;
	#endif
	uniform sampler2D uShadow;
	uniform mat4 uShadowView;
	uniform float uShadowLift, uShadowLeft, uCast;
	float hash(vec2 spot) { return fract(sin(dot(spot, vec2(127.1, 311.7))) * 43758.5453); }
	// 주광이 닿는 정도. 가장자리는 아홉 번 재서 망점으로 번지게 한다.
	float reached(vec3 spot) {
		vec4 seen = uShadowView * vec4(spot, 1.0);
		vec3 at = seen.xyz / seen.w * 0.5 + 0.5;
		if (uShadowLeft > 0.99 || seen.w <= 0.0 || any(lessThan(at, vec3(0.002))) || any(greaterThan(at, vec3(0.998)))) return 1.0;
		float open = 0.0;
		for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) open += step(at.z, texture(uShadow, at.xy + vec2(i, j) * 0.0009).r);
		// 책상 밑에는 바닥에서 되비친 빛이 남는다. 다리가 어둠에 묻히지 않는다.
		float left = max(uShadowLeft, 0.7 * (1.0 - smoothstep(0.55, 0.74, spot.y)));
		return mix(left, 1.0, open / 9.0);
	}
	float dots(vec2 spot) {
		vec2 turned = mat2(0.80, -0.60, 0.60, 0.80) * spot / uDot;
		return length(fract(turned) - 0.5) * 1.41;
	}
	#ifdef RISING
		// 건물마다 벽 색이 다르다. 아파트(0, 3)는 페인트를 칠한 듯 옅다.
		vec3 paint(float seed, float kind) {
			vec3 tint = seed < 0.3 ? uBase : seed < 0.55 ? vec3(0.37, 0.16, 0.80) : seed < 0.8 ? vec3(0.74, 0.13, 0.50) : vec3(0.05, 0.50, 0.68);
			tint = mix(uBase, tint, 0.85);
			return kind < 0.5 || kind > 2.5 ? mix(tint, vec3(0.86, 0.78, 0.96), 0.34) : tint;
		}
	#endif
	void main() {
		if (uCast > 0.5) {
			// 빛나는 간판과 글자는 그림자를 만들지 않는다.
			#ifdef SKY
				discard;
			#endif
			if (uGlow > 0.9) discard;
			outColor = outInfo = vec4(0.0);
			return;
		}
		float mark = 0.0;
		float grain = dots(gl_FragCoord.xy);
		#ifdef SKY
			float lift = clamp(normalize(vWorld - cameraPosition).y * 1.7 + 0.12, 0.0, 1.0);
			float band = step(grain, 1.15 - lift * 1.5);
			// 붓으로 길게 그은 구름. 지평선 쪽으로 갈수록 짙다.
			vec3 look = normalize(vWorld - cameraPosition);
			vec2 sweep = vec2(atan(look.x, -look.z) * 2.6 + look.y * 1.4, look.y * 30.0);
			vec2 cell = floor(sweep), part = fract(sweep);
			part.x = part.x * part.x * (3.0 - 2.0 * part.x);
			float brush = mix(hash(cell), hash(cell + vec2(1.0, 0.0)), part.x);
			float stroke = step(0.63, brush) * step(abs(part.y - 0.5), 0.06 + (brush - 0.63) * 1.1) * step(0.02, look.y);
			vec3 heaven = mix(uSkyTop, uSkyLow, band);
			heaven = mix(heaven, mix(uSkyLow, uRim, 0.45), stroke * step(grain, 1.25 - lift * 1.1));
			outColor = vec4(heaven, 1.0);
			outInfo = vec4(0.5, 0.5, 0.0, 400.0);
			return;
		#endif
		vec3 normal = normalize(vNormal2);
		vec3 toEye = normalize(cameraPosition - vWorld);
		if (dot(normal, toEye) < 0.0) normal = -normal;
		vec3 toKey = uKey - vWorld;
		float far = length(toKey);
		float light = max(dot(normal, toKey / far), 0.0) * uPower / (1.0 + far * far / (uRange * uRange));
		light *= reached(vWorld + normal * uShadowLift);
		light += uFill * (0.55 + 0.45 * normal.y);
		float mottled = light + (0.5 - grain) * 0.34;
		vec3 base = uBase;
		float glow = uGlow;
		float alpha = uAlpha;
		#ifdef PICTURE
			vec4 texel = texture(uMap, uCrop.xy + vUv2 * uCrop.zw);
			base = mix(base * texel.rgb, vec3(1.0, 0.88, 0.54), uBlank);
			alpha *= texel.a;
		#endif
		#ifdef TRIM
			// 건물에 붙은 상자. 0 콘크리트, 1 벽, 2 쇠, 3 난간, 4 실외기, 5 분홍, 6 하늘, 7 풀, 8 보도.
			float tone = vTower.z;
			vec3 coat = paint(vTower.x, 0.0);
			base = tone < 0.5 ? mix(coat, vec3(0.96, 0.92, 0.88), 0.5) : tone < 1.5 ? coat * 0.86 : tone < 2.5 ? vec3(0.16, 0.12, 0.40) : tone < 3.5 ? coat : tone < 4.5 ? vec3(0.78, 0.80, 0.95) : tone < 5.5 ? vec3(1.0, 0.18, 0.47) : tone < 6.5 ? vec3(0.30, 0.80, 1.0) : tone < 7.5 ? vec3(0.12, 0.64, 0.55) : vec3(0.42, 0.34, 0.74);
			mark = 0.03 + tone * 0.05;
			if (tone > 2.5 && tone < 3.5) {
				// 난간의 살. 멀면 가운데 색으로 뭉갠다.
				float along = (vSize.x > vSize.z ? vPlace.x : vPlace.z) * 2.6;
				float bar = mix(step(0.55, fract(along)), 0.45, smoothstep(0.2, 0.5, fwidth(along)));
				base = mix(uShade * 0.7, mix(coat, vec3(0.96, 0.92, 0.88), 0.6), max(bar, step(vSize.y * 0.86, vPlace.y)));
			}
		#endif
		#ifdef TOWER
			// 종류는 0 판상형 아파트, 1 사무 빌딩, 2 상가, 3 네 면이 모두 앞면인 탑상형 아파트. 소수부가 있으면 발코니를 형상으로 붙인 건물이다.
			float kind = floor(vTower.z), seed = vTower.x;
			bool flats = kind < 0.5 || kind > 2.5;
			base = paint(seed, kind);
			if (abs(normal.y) < 0.5) {
				bool side = abs(normal.x) > 0.5;
				bool blind = side && kind < 0.5;
				float breadth = side ? vSize.z : vSize.x;
				vec2 wall = vec2((side ? vPlace.z : vPlace.x) + breadth * 0.5, vPlace.y);
				// 너비를 칸으로 나눠떨어지게 해서 창이 모서리에서 잘리지 않는다. 층고는 어디서나 2.5다.
				vec2 pitch = vec2(breadth / (blind ? 1.0 : max(1.0, floor(breadth / (flats ? 3.3 : kind < 1.5 ? 2.0 : 2.7) + 0.5))), 2.5);
				vec2 cell = floor(wall / pitch);
				vec2 spot = wall - cell * pitch;
				vec2 thin = fwidth(wall) / pitch;
				float coarse = max(thin.x, thin.y);
				vec2 low = blind ? vec2(pitch.x * 0.5 - 0.5, 0.8) : flats ? vec2(0.2, 0.16) : kind < 1.5 ? vec2(0.09, 0.62) : vec2(0.38, 0.72);
				vec2 high = blind ? vec2(pitch.x * 0.5 + 0.5, 1.9) : flats ? vec2(pitch.x - 0.2, 2.16) : kind < 1.5 ? vec2(pitch.x - 0.09, 2.42) : vec2(pitch.x - 0.38, 2.12);
				bool inside = all(greaterThan(spot, low)) && all(lessThan(spot, high)) && wall.y < (blind ? vSize.y - 6.0 : floor((vSize.y - 0.4) / 2.5) * 2.5);
				float pick = hash(cell + seed * 91.0 + (side ? 31.0 : 0.0));
				float shut = hash(cell + seed * 17.0 + (side ? 7.0 : 0.0));
				// 같은 층은 함께 켜지는 일이 많다. 사무 빌딩은 더 그렇다.
				pick = mix(pick, hash(vec2(cell.y, seed * 53.0)), flats ? 0.2 : 0.5);
				float hue = fract(seed * 7.3 + step(0.8, fract(pick * 37.0)) * 0.4);
				vec3 lamp = hue < 0.45 ? uLit : hue < 0.72 ? uRim : mix(uLit, vec3(0.30, 0.95, 1.0), 0.8);
				bool on = pick < uWindows;
				bool rail = kind < 0.5 && !side && fract(vTower.z) < 0.25 && spot.y > 0.12 && spot.y < 0.95;
				if (coarse > 0.45) {
					// 너무 멀어 창이 한 픽셀보다 작으면 망점으로 뭉갠다.
					base = mix(base, lamp, step(grain, uWindows * (blind ? 0.12 : 0.5)));
				} else if (rail && wall.y < vSize.y - 1.0) {
					base = spot.y > 0.84 ? base * 1.2 : base * 0.72;
				} else if (inside) {
					// 시선이 벽 안으로 1만큼 들어갈 때 옆과 위로 움직이는 거리. 이 값으로 창틀의 두께와 방 안쪽을 그린다.
					vec2 slope = -vec2(side ? toEye.z : toEye.x, toEye.y) / max(dot(toEye, normal), 0.14);
					vec2 pane = spot + slope * (flats ? 0.3 : kind < 1.5 ? 0.12 : 0.26);
					vec2 room = high - low, part = pane - low;
					base = on ? lamp : uShade * 0.6;
					glow = on ? 1.0 : 0.6;
					if (coarse < 0.045) mark = 0.5;
					if (coarse < 0.12) {
						float leaf = room.x / (flats ? 4.0 : kind < 1.5 ? 1.0 : 2.0);
						float sash = min(abs(part.x - leaf * floor(part.x / leaf + 0.5)), min(part.y, room.y - part.y));
						if (any(lessThan(part, vec2(0.0))) || any(greaterThan(part, room))) {
							// 창틀 안쪽 벽.
							base = part.y > room.y ? uShade * 0.8 : mix(uShade, paint(seed, kind), 0.45);
							glow = 0.85;
							mark = 0.25;
						} else if (sash < 0.045 || (flats && abs(part.y - 1.45) < 0.03)) {
							base = mix(uShade, paint(seed, kind), 0.7);
							glow = 0.5;
						} else if (on) {
							// 방. 시선이 옆벽, 천장과 바닥, 안쪽 벽 가운데 어디에 먼저 닿는지 잰다.
							vec2 reach = vec2(slope.x > 0.0 ? room.x - part.x : part.x, slope.y > 0.0 ? room.y - part.y : part.y) / max(abs(slope), vec2(0.001));
							float met = min(min(reach.x, reach.y), 2.6);
							vec2 back = part + slope * met;
							base = met > 2.59 ? lamp : reach.x < reach.y ? lamp * 0.72 : slope.y > 0.0 ? lamp * 0.86 : lamp * 0.5;
							if (met > 2.59 && back.y < 0.62 && fract(back.x * 0.5 + shut) < 0.55) base = lamp * 0.42;
							if (met > 2.59 && back.y > 1.0 && back.y < 1.5 && fract(back.x * 0.7 + shut * 3.0) < 0.3) base = mix(lamp, uShade, 0.45);
							// 창가에 선 사람과 한쪽으로 걷은 커튼.
							vec2 body = part + slope * 0.9 - vec2(room.x * (0.25 + shut * 2.2), 0.0);
							if (shut < 0.2 && (length((body - vec2(0.0, 1.38)) * vec2(1.0, 0.85)) < 0.17 || (abs(body.x) < 0.27 - 0.05 * body.y && body.y < 1.2))) base = uShade * 0.5;
							if (shut > 0.5 && part.x < room.x * (shut - 0.32)) base = mix(lamp, uRim, 0.25) * (0.66 + 0.2 * step(0.5, fract(part.x * 3.0)));
						} else if (abs(fract((part.x + part.y * 0.7) * 0.28 + shut + slope.x * 0.12) - 0.5) < 0.09) {
							base = mix(uShade, uSkyLow, 0.5);
						}
					}
				} else if (coarse < 0.2) {
					// 층 사이의 띠, 옆면에 칠한 줄, 가까이서만 보이는 타일 줄눈.
					if (spot.y < 0.12) base = mix(base, vec3(0.96, 0.92, 0.88), 0.35);
					else if (blind && (wall.x < breadth * 0.18 || wall.x > breadth * 0.94)) base = mix(base, uRim, 0.55);
					else if (kind > 1.5 && !flats && coarse < 0.012 && min(fract(wall.y * 3.2), fract(wall.x * 1.6 + 0.5 * floor(mod(wall.y * 3.2, 2.0)))) < 0.07) base *= 0.7;
				}
			}
		#endif
		if (alpha < 0.5) discard;
		vec3 color = mix(uShade, base, step(0.36, mottled));
		color = mix(color, mix(base, uLit, uGloss), step(0.86, mottled));
		// 피사체 뒤쪽 위에서 오는 빛. 실루엣 가장자리에만 얇고 또렷하게 맺힌다.
		float edge = 1.0 - max(dot(normal, toEye), 0.0);
		float back = smoothstep(0.0, 0.5, normal.y * 0.6 + abs(normal.x) * 0.5);
		color = mix(color, uRim, step(0.66, edge * back + edge * 0.12) * step(normal.y, 0.97) * (1.0 - glow));
		color = mix(color, base, glow);
		#ifndef PICTURE
		// 여기부터는 바깥 풍경만. 방 안은 6m를 넘지 않는다.
		float away = -vView.z;
		if (away > 8.0 && uGlow < 0.9) {
			// 그늘에는 망점 위에 펜으로 그은 빗금을 겹친다.
			float hatch = step(0.7, fract((gl_FragCoord.x + gl_FragCoord.y) / (uDot * 1.7)));
			color = mix(color, color * 0.62, hatch * step(light, 0.3) * (1.0 - glow) * (1.0 - smoothstep(50.0, 110.0, away)));
			// 거리의 네온이 벽을 타고 올라온다.
			float neon = exp(-max(vWorld.y + 24.0, 0.0) / 8.0) * step(0.02, uWindows) * step(0.04, uGrow);
			#ifndef RISING
				// 차와 사람, 나무는 제 색이 남아야 무엇인지 읽힌다.
				neon *= 0.42;
			#endif
			if (normal.y > 0.97) {
				// 젖은 길바닥에 간판 빛이 길게 비친다.
				float lane = hash(vec2(floor(vWorld.x * 1.3), floor(vWorld.z * 0.07)));
				vec3 wet = lane < 0.86 ? uRim : lane < 0.93 ? uLit : vec3(0.30, 0.95, 1.0);
				float spill = step(0.78, lane) * step(abs(vWorld.x), 60.0) * step(vWorld.y, -23.0) * step(0.02, uWindows) * step(hash(floor(vWorld.xz * 0.07)) * 0.5 + 0.04, uGrow);
				color = mix(color, wet, spill * step(grain, 0.34 + 0.3 * sin(vWorld.z * 0.45 + lane * 60.0)) * 0.85);
			} else {
				color = mix(color, uRim, step(grain, neon * 0.95) * (1.0 - glow * 0.8) * 0.8);
			}
			// 멀수록 하늘색에 잠긴다. 절반은 색으로, 절반은 망점으로 덮는다.
			vec3 air = mix(uSkyLow, uSkyTop, clamp((vWorld.y + 6.0) / 80.0, 0.0, 1.0));
			float haze = smoothstep(38.0, 215.0, away) * (1.0 - glow * 0.35);
			color = mix(color, air, haze * 0.62);
			color = mix(color, air, step(grain, haze * 0.8) * 0.75);
		}
		#endif
		vec3 seen = normalize(mat3(viewMatrix) * normal);
		outColor = vec4(color, 1.0);
		outInfo = vec4(seen.xy * 0.5 + 0.5, uId + mark, -vView.z);
	}
`;

let serial = 0;

interface InkOptions {
	/** 1이면 빛과 상관없이 제 색으로 빛난다. */
	glow?: number;
	/** 하이라이트가 제 색을 덮는 정도. 머리카락과 털은 낮춰야 검게 남는다. */
	gloss?: number;
	map?: Texture;
	/** TOWER는 창이 난 건물, TRIM은 건물에 붙어 함께 솟는 상자, SKY는 하늘, PIECES는 그림을 나눠 가진 조각. */
	kind?: 'TOWER' | 'TRIM' | 'SKY' | 'PIECES';
}

/** 잉크 재질. 재질마다 번호가 달라 서로 맞닿은 곳에 외곽선이 생긴다. */
export const ink = (color: string, { glow = 0, gloss = 0.72, map, kind }: InkOptions = {}) => {
	serial += 1;

	return new ShaderMaterial({
		glslVersion: GLSL3,
		side: DoubleSide,
		defines: {
			...(map ? { PICTURE: '' } : {}),
			...(kind ? { [kind]: '' } : {}),
			...(kind === 'TOWER' || kind === 'TRIM' ? { RISING: '' } : {}),
		},
		uniforms: {
			...shared,
			uBase: { value: raw(color) },
			uGlow: { value: glow },
			uGloss: { value: gloss },
			uAlpha: { value: 1 },
			uBlank: { value: 0 },
			uId: { value: (serial * 0.37) % 7 },
			uMap: { value: map ?? null },
			uCrop: { value: new Vector4(0, 0, 1, 1) },
		},
		vertexShader: VERTEX,
		fragmentShader: FRAGMENT,
	});
};

/** 재질의 값을 바꾼다. 없는 이름이면 조용히 넘어가지 않고 터지게 둔다. */
export const dial = (material: ShaderMaterial, name: 'uGlow' | 'uBlank', value: number) => {
	const slot = material.uniforms[name];

	if (slot) {
		slot.value = value;
	}
};

/** 그림에서 보여 줄 조각(왼쪽, 아래, 너비, 높이). 흐르는 코드에 쓴다. */
export const crop = (material: ShaderMaterial, ...part: [number, number, number, number]) => {
	(material.uniforms.uCrop?.value as Vector4 | undefined)?.set(...part);
};

export const applyPalette = (palette: Palette) => {
	shared.uShade.value.copy(raw(palette.shade));
	shared.uLit.value.copy(raw(palette.lit));
	shared.uRim.value.copy(raw(palette.rim));
	shared.uSkyTop.value.copy(raw(palette.skyTop));
	shared.uSkyLow.value.copy(raw(palette.skyLow));
	shared.uKey.value.set(...palette.key);
	shared.uPower.value = palette.power;
	shared.uRange.value = palette.range;
	shared.uFill.value = palette.fill;
};

/** 화면 속 한 칸. 왼쪽 아래가 0, 오른쪽 위가 1이다. */
export interface Frame {
	left: number;
	low: number;
	right: number;
	high: number;
}

export interface Print {
	time: number;
	/** 칸 사이 선의 기울기. */
	skew: number;
	/** 인쇄 색이 어긋난 정도(픽셀). */
	shift: number;
	/** 화면 가장자리의 속도선. 0~1. */
	rush: number;
	/** 한 프레임 번쩍임. 0~1. */
	flash: number;
	fade: number;
	gutter: string;
}

const MOST = 4;

const COMPOSITE = `
	in vec2 vUv2;
	out vec4 outColor;
	uniform sampler2D uColor, uInfo;
	uniform vec2 uSize;
	uniform vec4 uFrames[${MOST}];
	uniform int uCount;
	uniform float uTime, uSkew, uShift, uRush, uFlash, uFade, uLine;
	uniform vec3 uGutter;
	float hash(vec2 spot) { return fract(sin(dot(spot, vec2(12.9898, 78.233))) * 43758.5453); }
	float noise(vec2 spot) {
		vec2 cell = floor(spot), part = fract(spot);
		part = part * part * (3.0 - 2.0 * part);
		return mix(mix(hash(cell), hash(cell + vec2(1, 0)), part.x), mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), part.x), part.y);
	}
	float differs(vec4 here, vec2 spot) {
		vec4 there = texture(uInfo, spot);
		float gap = abs(here.w - there.w) / max(min(here.w, there.w), 0.05);
		float turn = length(here.xy - there.xy);
		return max(max(step(0.09, gap), step(0.01, abs(here.z - there.z))), step(0.34, turn));
	}
	void main() {
		vec2 page = vUv2;
		page.x += (page.y - 0.5) * uSkew;
		vec2 px = 1.0 / uSize;
		// 손으로 그은 선처럼 초당 여덟 번 떨린다.
		float boil = floor(uTime * 8.0);
		vec2 wobble = (vec2(noise(page * 46.0 + boil), noise(page * 46.0 + boil + 40.0)) - 0.5) * px * 3.2;
		vec2 spot = page + wobble;
		vec4 here = texture(uInfo, spot);
		// 초점이 나간 먼 곳은 흐리지 않고 세 잉크가 어긋난다.
		float remote = smoothstep(42.0, 170.0, here.w);
		vec2 slip = vec2(uShift, uShift * 0.4) * px * (1.0 + remote * 2.6);
		vec3 color = vec3(texture(uColor, page + slip).r, texture(uColor, page).g, texture(uColor, page - slip).b);
		// 먼 불빛 둘레에는 큰 망점이 번진다.
		float coarse = uLine * 7.5;
		vec2 turned = mat2(0.8, -0.6, 0.6, 0.8) * gl_FragCoord.xy / coarse;
		vec2 core = mat2(0.8, 0.6, -0.6, 0.8) * (floor(turned) + 0.5) * coarse * px;
		core.x += (core.y - 0.5) * uSkew;
		vec2 hop = px * coarse * 0.8;
		vec3 halo = 0.25 * (texture(uColor, core + vec2(hop.x, 0.0)).rgb + texture(uColor, core - vec2(hop.x, 0.0)).rgb + texture(uColor, core + vec2(0.0, hop.y)).rgb + texture(uColor, core - vec2(0.0, hop.y)).rgb);
		float shine = clamp((dot(halo, vec3(0.34, 0.46, 0.2)) - 0.4) * 1.3, 0.0, 0.44);
		color = mix(color, min(halo * 1.3, 1.0), step(length(fract(turned) - 0.5), shine) * 0.5 * smoothstep(24.0, 80.0, here.w));
		// 두 면이 맞닿은 틈은 빛이 덜 든다. 양옆보다 움푹한 만큼 망점으로 눌러 찍는다. 1/깊이로 재면 기운 평면은 걸리지 않는다.
		float crease = 0.0;
		for (int i = 0; i < 8; i++) {
			float angle = float(i) * 0.785 + 0.3;
			vec2 arm = vec2(cos(angle), sin(angle)) * uLine * (i < 4 ? 5.0 : 11.0) * px;
			float one = here.w / max(texture(uInfo, page + arm).w, 0.05) - 1.0;
			float two = here.w / max(texture(uInfo, page - arm).w, 0.05) - 1.0;
			if (max(abs(one), abs(two)) < 0.2) crease += clamp((one + two) * (i < 4 ? 16.0 : 8.0), 0.0, 1.0);
		}
		crease = min(crease * 0.32, 0.85) * (1.0 - smoothstep(50.0, 120.0, here.w));
		color *= mix(vec3(1.0), vec3(0.4, 0.32, 0.6), step(length(fract(mat2(0.8, -0.6, 0.6, 0.8) * gl_FragCoord.xy / (uLine * 2.6)) - 0.5) * 1.41, crease));
		// 가까운 것은 굵게, 먼 것은 가늘게.
		float weight = uLine * mix(1.5, 0.55, clamp(here.w / 14.0, 0.0, 1.0)) * (0.65 + 0.7 * noise(page * 18.0));
		float edge = 0.0;
		edge = max(edge, differs(here, spot + vec2(weight, 0.0) * px));
		edge = max(edge, differs(here, spot - vec2(weight, 0.0) * px));
		edge = max(edge, differs(here, spot + vec2(0.0, weight) * px));
		edge = max(edge, differs(here, spot - vec2(0.0, weight) * px));
		// 먼 건물의 윤곽은 검정 대신 제 색을 짙게 쓴 선으로 긋는다.
		vec3 pen = mix(vec3(0.03, 0.025, 0.07), color * 0.5, smoothstep(45.0, 150.0, here.w));
		color = mix(color, pen, edge * step(here.w, 260.0));

		float aspect = uSize.x / uSize.y;
		float inside = 0.0;
		float border = 0.0;
		vec2 middle = vec2(0.5);
		for (int i = 0; i < uCount; i++) {
			vec4 frame = uFrames[i];
			vec2 near = min(page - frame.xy, frame.zw - page) * vec2(uSize.x, uSize.y);
			float depth = min(near.x, near.y);
			// 그림 위에 얹은 작은 칸은 둘레에 종이 여백을 남긴다.
			if (i > 0 && depth <= 0.0 && depth > -uLine * 6.0) inside = 0.0;
			if (depth > 0.0) {
				inside = 1.0;
				border = uCount > 1 ? 1.0 - step(uLine * 2.6, depth) : 0.0;
				middle = (frame.xy + frame.zw) * 0.5;
			}
		}
		// 속도선. 칸 한가운데로 빨려 든다.
		vec2 ray = (page - middle) * vec2(aspect, 1.0);
		float spoke = floor(atan(ray.y, ray.x) * 34.0);
		float reach = 0.78 - uRush * 0.5 + hash(vec2(spoke, floor(uTime * 4.0))) * 0.34;
		float streak = step(reach, length(ray)) * step(0.45, hash(vec2(spoke, 3.0 + floor(uTime * 4.0)))) * step(0.01, uRush);
		color = mix(color, spoke - 2.0 * floor(spoke / 2.0) < 0.5 ? vec3(0.03, 0.025, 0.07) : vec3(1.0, 0.97, 0.88), streak);
		color = mix(color, vec3(1.0, 0.96, 0.82), uFlash);
		color = mix(color, vec3(0.03, 0.025, 0.07), border);
		color = mix(uGutter, color, inside);
		// 종이 결과 잉크 얼룩.
		color *= 0.95 + 0.08 * noise(vUv2 * uSize * 0.35) + 0.04 * noise(vUv2 * 9.0);
		color += (hash(gl_FragCoord.xy + floor(uTime * 12.0)) - 0.5) * 0.045;
		outColor = vec4(color * uFade, 1.0);
	}
`;

/** 그림자 그림의 한 변(픽셀)과, 바깥에서 그림자를 재는 반경. */
const SHADOW = 2048;
const REACH = 62;

/** 칸마다 장면을 찍어 한 장에 모은 뒤 인쇄한다. */
export const createPress = (renderer: WebGLRenderer) => {
	const target = new WebGLRenderTarget(1, 1, {
		count: 2,
		type: HalfFloatType,
		minFilter: NearestFilter,
		magFilter: NearestFilter,
	});
	const uniforms = {
		uColor: { value: target.textures[0] },
		uInfo: { value: target.textures[1] },
		uSize: { value: new Vector2(1, 1) },
		uFrames: { value: Array.from({ length: MOST }, () => new Vector4()) },
		uCount: { value: 1 },
		uTime: { value: 0 },
		uSkew: { value: 0 },
		uShift: { value: 0 },
		uRush: { value: 0 },
		uFlash: { value: 0 },
		uFade: { value: 1 },
		uLine: { value: 1.5 },
		uGutter: { value: new Color() },
	};
	const material = new ShaderMaterial({
		glslVersion: GLSL3,
		depthTest: false,
		uniforms,
		vertexShader: 'out vec2 vUv2; void main() { vUv2 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
		fragmentShader: COMPOSITE,
	});
	const sheet = new Mesh(new PlaneGeometry(2, 2), material);
	const page = new Scene();
	const flat = new OrthographicCamera();
	const slant = new Matrix4();
	const shade = new WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: new DepthTexture(SHADOW, SHADOW) });
	/** 방의 주광은 모니터, 바깥의 주광은 해와 달이다. */
	const lamp = new PerspectiveCamera(140, 1, 0.04, 6);
	const sun = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 1, 420);
	const middle = new Vector3();
	let cast = '';
	const way = new Vector3();

	sheet.frustumCulled = false;
	page.add(sheet);
	renderer.autoClear = false;

	return {
		begin: () => {
			cast = '';
			target.scissorTest = false;
			target.viewport.set(0, 0, target.width, target.height);
			renderer.setRenderTarget(target);
			renderer.clear();
			uniforms.uCount.value = 0;
		},
		/** 주광의 자리에서 장면을 한 번 찍어 둔다. 바깥은 넓어서 카메라 앞쪽만 잰다. */
		cast: (scene: Scene, camera: PerspectiveCamera, isInside: boolean) => {
			const eye = isInside ? lamp : sun;
			const key = shared.uKey.value;
			const place = isInside ? key.toArray().join() : '';

			// 같은 방을 여러 칸에 나눠 찍을 때는 그림자를 한 번만 찍는다.
			if (place && place === cast) {
				return;
			}

			cast = place;

			if (isInside) {
				lamp.position.copy(key);
				lamp.lookAt(key.x, key.y - 0.36, key.z + 1);
			} else {
				camera.updateMatrixWorld();
				camera.getWorldDirection(way);
				middle.copy(camera.position).addScaledVector(way, REACH * 0.75);
				// 방향은 반올림하기 전 자리에서 잰다. 카메라가 움직일 때 그림자가 튀지 않는다.
				way.copy(key).sub(middle).normalize();
				sun.position.copy(middle.round()).addScaledVector(way, 200);
				sun.lookAt(middle);
			}

			shared.uShadow.value = null;
			shared.uCast.value = 1;
			renderer.setRenderTarget(shade);
			renderer.clear();
			renderer.render(scene, eye);
			shared.uCast.value = 0;
			shared.uShadow.value = shade.depthTexture;
			shared.uShadowView.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
			shared.uShadowLift.value = isInside ? 0.006 : 0.16;
			shared.uShadowLeft.value = isInside ? 0.2 : 0.62;
		},
		/** 그림자를 끈다. 해상도를 다 낮춰도 느린 기기에서 쓴다. */
		plain: () => {
			shared.uShadowLeft.value = 1;
		},
		/** 한 칸을 찍는다. 선이 기운 만큼 카메라를 반대로 눕혀 그림은 똑바로 보이게 한다. */
		panel: (scene: Scene, camera: PerspectiveCamera, frame: Frame, skew: number) => {
			const { width, height } = target;
			const box = [
				Math.round(frame.left * width),
				Math.round(frame.low * height),
				Math.round((frame.right - frame.left) * width),
				Math.round((frame.high - frame.low) * height),
			] as const;

			if (box[2] < 2 || box[3] < 2 || uniforms.uCount.value >= MOST) {
				return;
			}

			uniforms.uFrames.value[uniforms.uCount.value]?.set(frame.left, frame.low, frame.right, frame.high);
			uniforms.uCount.value += 1;
			camera.aspect = box[2] / box[3];
			camera.updateProjectionMatrix();
			slant.set(1, (skew * width * box[3]) / (height * box[2]), 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
			camera.projectionMatrix.premultiply(slant);
			camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
			target.viewport.set(...box);
			target.scissor.set(...box);
			target.scissorTest = true;
			renderer.setRenderTarget(target);
			renderer.clear();
			renderer.render(scene, camera);
		},
		print: (look: Print) => {
			uniforms.uTime.value = look.time;
			uniforms.uSkew.value = look.skew;
			uniforms.uShift.value = look.shift * (uniforms.uLine.value / 1.5);
			uniforms.uRush.value = look.rush;
			uniforms.uFlash.value = look.flash;
			uniforms.uFade.value = look.fade;
			uniforms.uGutter.value.copy(raw(look.gutter));
			renderer.setRenderTarget(null);
			renderer.clear();
			renderer.render(page, flat);
		},
		resize: (width: number, height: number, ratio: number) => {
			target.setSize(Math.round(width * ratio), Math.round(height * ratio));
			uniforms.uSize.value.set(target.width, target.height);
			uniforms.uLine.value = Math.max(1, ratio * Math.min(1.35, 0.7 + width / 2200));
			shared.uDot.value = 4.6 * ratio;
		},
		dispose: () => {
			target.dispose();
			shade.depthTexture?.dispose();
			shade.dispose();
			material.dispose();
			sheet.geometry.dispose();
		},
	};
};
