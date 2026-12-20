import Image from 'next/image';
import Link from 'next/link';
import { FILM } from '@/constants/film';
import { HOME_DOC_LINKS, HOME_SCREENS, HOME_TIMINGS } from '@/constants/home';
import { INTRO, PROFILE } from '@/constants/profile';
import { WORKS } from '@/constants/works';

const hostOf = (href: string) => href.replace(/^https?:\/\//, '').replace(/\/$/, '');

/**
 * 영화의 대본이자 자막. 서버가 그리는 것은 위에서 아래로 읽히는 글 한 편이다.
 *
 * 영화 모드에서는 같은 요소들이 화면 한쪽에 겹쳐 놓이고, useFilm이 `data-from`~`data-to`(초) 구간에
 * 드는 것만 켠다. `data-to`가 없으면 끝까지 켜 둔다. 글이 따로 있지 않아서 JS가 없거나 WebGL이 안 떠도
 * 내용은 그대로 읽힌다.
 */
export const FilmScript = () => {
	return (
		<div className="film-script">
			<section className="film-cut">
				<h1 className="sr-only">{PROFILE.tagline}</h1>
				<p className="film-mono film-cue" data-from={0} data-to={FILM.toolsAt}>
					<span className="film-bit">
						{PROFILE.name} · {PROFILE.nameEn}
					</span>
					<span className="film-bit">
						{PROFILE.role} @ {PROFILE.company} · {PROFILE.career}
					</span>
				</p>
				<p className="film-word" aria-hidden>
					<span className="film-cue" data-from={0} data-to={FILM.toolsAt}>
						없으면,
					</span>{' '}
					<span className="film-cue" data-from={FILM.makeAt} data-to={FILM.toolsAt}>
						만든다.
					</span>
				</p>
				<p className="film-lede film-cue" data-from={FILM.makeAt + 1} data-to={FILM.toolsAt}>
					{INTRO[0]} {INTRO[1]}
				</p>
			</section>

			<section className="film-cut">
				<h2 className="film-heading">없어서 만든 도구</h2>
				<ol className="film-stack">
					{WORKS.map((work, index) => {
						const from = FILM.toolsAt + index * FILM.toolStep;

						return (
							<li key={work.name} className="film-pair">
								<p className="film-void film-cue" data-from={from} data-to={from + FILM.toolStep}>
									{work.reason}
								</p>
								<div
									className="film-made film-cue"
									data-from={from + FILM.toolLand}
									data-to={from + FILM.toolStep}
								>
									<p className="film-name">{work.name}</p>
									<p className="film-mono">{work.stack}</p>
									<a
										href={work.href}
										target="_blank"
										rel="noreferrer"
										className="film-link film-mono"
									>
										{hostOf(work.href)}
									</a>
								</div>
							</li>
						);
					})}
				</ol>
			</section>

			<section className="film-cut">
				<h2 className="film-heading">없어서 만든 서비스</h2>
				<ol className="film-stack">
					{HOME_SCREENS.map((screen, index) => {
						const from = FILM.screensAt + index * FILM.screenStep;

						return (
							<li key={screen.project.name} className="film-pair">
								<p className="film-void film-cue" data-from={from} data-to={from + FILM.screenStep}>
									{screen.missing}
								</p>
								<div
									className="film-made film-cue"
									data-from={from + FILM.screenLand}
									data-to={from + FILM.screenStep}
								>
									{screen.now ? <p className="film-now">지금 만드는 것</p> : null}
									<p className="film-name">{screen.project.name}</p>
									<p className="film-mono">
										{screen.project.org} · {screen.period}
									</p>
									<p className="film-mono">{screen.project.stack}</p>
									{screen.project.href ? (
										<a
											href={screen.project.href}
											target="_blank"
											rel="noreferrer"
											className="film-link film-mono"
										>
											{hostOf(screen.project.href)}
										</a>
									) : null}
									{/* 영화에서는 같은 화면이 3D 무대에 선다. 이 그림은 글로 볼 때만 나온다. */}
									<Image
										src={screen.project.image ?? ''}
										alt={screen.project.imageAlt ?? ''}
										width={1040}
										height={649}
										loading="lazy"
										className="film-shot"
									/>
								</div>
							</li>
						);
					})}
				</ol>
			</section>

			<section className="film-cut">
				<h2 className="film-heading">걸린 시간</h2>
				<ul className="film-timings">
					{HOME_TIMINGS.map((timing, index) => (
						<li
							key={timing.what}
							className="film-timing film-cue"
							data-from={FILM.timingsAt + index * FILM.timingStep}
							data-to={FILM.closeAt}
						>
							<span className="film-count">
								{timing.value}
								<span className="film-unit">{timing.unit}</span>
							</span>
							<span className="film-what">{timing.what}</span>
						</li>
					))}
				</ul>
			</section>

			<section className="film-cut film-stack">
				<p className="film-void film-cue" data-from={FILM.closeAt} data-to={FILM.askAt}>
					그래서, 다음은
				</p>
				<div className="film-close film-cue" data-from={FILM.askAt}>
					<h2 className="film-word">무엇을 만들까요.</h2>
					<p className="film-lede">
						어려운 프로젝트일수록 좋습니다. 아직 아무도 만들지 않은 것이면 더 좋고요.
					</p>
					<a href={`mailto:${PROFILE.email}`} className="film-cta">
						{PROFILE.email}
					</a>
					<nav className="film-foot" aria-label="바깥 링크와 사이트 문서">
						<a href={PROFILE.github} target="_blank" rel="noreferrer" className="film-link">
							GitHub
						</a>
						<a href={PROFILE.linkedin} target="_blank" rel="noreferrer" className="film-link">
							LinkedIn
						</a>
						{HOME_DOC_LINKS.map((item) => (
							<Link key={item.href} href={item.href} prefetch={false} className="film-link">
								{item.label}
							</Link>
						))}
					</nav>
					<p className="film-mono">
						© {PROFILE.handle} · {PROFILE.name} · {PROFILE.location}
					</p>
				</div>
			</section>
		</div>
	);
};
