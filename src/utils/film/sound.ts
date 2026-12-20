import { FILM } from '@/constants/film';

const SPAN = FILM.duration - FILM.extraAt;
/** 파일에는 덤이 두 바퀴 들어 있다. 두 번째 바퀴만 되풀이해야 이음매가 들리지 않는다(scripts/film-score.ts). */
const LOOP_END = FILM.duration + SPAN;
/** 처음 켤 때의 음량(0~1). 1이면 파일의 크기 그대로다. */
export const VOLUME = 0.7;
/** 그림과 소리가 이만큼(초) 벌어지면 다시 맞춘다. */
const DRIFT = 0.12;
/** 켜고 끌 때 딱 소리가 나지 않게 흐리는 시간(초). */
const FADE = 0.06;

const spotAt = (time: number) => (time < LOOP_END ? time : FILM.duration + ((time - FILM.duration) % SPAN));

/**
 * 영화의 소리. 스스로 흐르지 않고 매 프레임 영화의 시각을 따라간다.
 * 브라우저가 소리를 막지 않도록 사용자가 버튼을 누른 순간에 만들어야 한다.
 */
export const createSound = (initial: number) => {
	const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };

	// iPhone은 무음 스위치가 켜지면 Web Audio를 막는다. 사용자가 직접 켠 소리라서 동영상처럼 재생으로 다룬다.
	if (audioSession) {
		audioSession.type = 'playback';
	}

	const context = new AudioContext();
	let level = initial;
	let buffer: AudioBuffer | undefined;
	let voice: { source: AudioBufferSourceNode; gain: GainNode; offset: number } | undefined;

	const stop = () => {
		if (voice) {
			voice.gain.gain.cancelScheduledValues(context.currentTime);
			voice.gain.gain.setTargetAtTime(0, context.currentTime, FADE / 3);
			voice.source.stop(context.currentTime + FADE * 2);
			voice = undefined;
		}
	};

	const start = (sound: AudioBuffer, time: number) => {
		const source = context.createBufferSource();
		const gain = context.createGain();

		source.buffer = sound;
		source.loop = true;
		source.loopStart = FILM.duration;
		source.loopEnd = LOOP_END;
		gain.gain.setValueAtTime(0, context.currentTime);
		// 직선 경사는 끝 시각이 앞에 있어 곧바로 멈추면 지워지고 0으로 튄다. 탐색 바를 끌 때 지직거린다.
		gain.gain.setTargetAtTime(level, context.currentTime, FADE / 3);
		source.connect(gain).connect(context.destination);
		source.start(0, spotAt(time));
		voice = { source, gain, offset: time - context.currentTime };
	};

	const load = async () => {
		const response = await fetch('/audio/film.mp3');

		if (!response.ok) {
			throw new Error(`소리 파일 응답 ${response.status}`);
		}

		buffer = await context.decodeAudioData(await response.arrayBuffer());
	};

	return {
		load,
		/** 영화의 시각을 알린다. 멈춰 있으면 소리도 멈추고, 건너뛰었으면 그 자리로 옮긴다. */
		follow: (time: number, running: boolean) => {
			if (!running || !buffer || context.state !== 'running') {
				stop();
			} else if (!voice || Math.abs(voice.offset + context.currentTime - time) > DRIFT) {
				stop();
				start(buffer, time);
			}
		},
		/** 음량을 바꾼다. 막대를 끌 때 지글거리지 않게 짧게 흐린다. */
		volume: (next: number) => {
			level = next;

			if (voice) {
				voice.gain.gain.cancelScheduledValues(context.currentTime);
				voice.gain.gain.setTargetAtTime(level, context.currentTime, FADE / 3);
			}
		},
		resume: () => {
			void context.resume();
		},
		dispose: () => {
			void context.close();
		},
	};
};

export type Sound = ReturnType<typeof createSound>;
