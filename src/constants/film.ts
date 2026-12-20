/**
 * 홈 영화의 시간표(초). 자막(FilmScript)과 3D 장면(createFilm)이 같은 표를 읽는다.
 * 컷 길이를 바꾸려면 여기만 고친다. 장면의 모든 상태는 시간의 순수 함수라 어디로 건너뛰어도 맞는다.
 */
export const FILM = {
	duration: 127.2,
	/** 찾아봐도 없다는 답이 뜨고 손이 멎는 순간. */
	voidAt: 9.4,
	/** 첫 엔터를 내리치는 순간. "만든다."가 여기서 켜진다. */
	makeAt: 13.4,
	toolsAt: 18.2,
	toolStep: 3.9,
	/** 항목이 시작되고 건물·화면이 솟기까지. 그 사이에는 "없어서"만 읽힌다. */
	toolLand: 1.1,
	/** 도시가 통째로 정전되는 순간. */
	outAt: 42.6,
	/** 캄캄한 방에서 다시 첫 키를 누르는 순간. */
	restartAt: 48.2,
	screensAt: 50.2,
	/** 화면 하나의 길이. 이름부터 링크까지 다 읽는 데 9초쯤 걸린다. 줄이면 글을 놓친다. */
	screenStep: 11,
	screenLand: 1.5,
	timingsAt: 83.2,
	timingStep: 4.6,
	closeAt: 101.6,
	askAt: 106.4,
	/** 본편이 끝나고 덤이 시작되는 시각. 여기부터 duration까지를 끝없이 되풀이한다. */
	extraAt: 112.2,
} as const;

/** 장면 이름. 시작 시각 순. 화면에는 없고 탐색 바의 aria-valuetext가 스크린리더에 읽어 준다. */
export const FILM_CHAPTERS = [
	{ label: '없으면', at: 0 },
	{ label: '도구', at: FILM.toolsAt },
	{ label: '화면', at: FILM.screensAt },
	{ label: '시간', at: FILM.timingsAt },
	{ label: '다음', at: FILM.closeAt },
] as const;
