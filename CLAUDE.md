# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Development Commands

```bash
bun run dev           # Dev server on port 3000
bun run build         # Static export → out/
bun run lint          # ESLint
bun run eslint:fix    # ESLint --fix (Tailwind class order 등 자동 정리)
bun run type-check    # tsc --noEmit
bun run prettier      # Prettier --write .
bun run score         # 홈 영화의 소리를 다시 굽는다(ffmpeg 필요)
```

### Bun

패키지 매니저, 스크립트 실행기, 런타임이 모두 **Bun**이다(>= 1.4.4). npm, yarn, pnpm, npx, node는 쓰지 않는다.

| 하려는 일                       | 명령                                            |
| ------------------------------- | ----------------------------------------------- |
| 설치 / lockfile 그대로 설치(CI) | `bun install` / `bun ci`                        |
| 패키지 추가, 제거               | `bun add <이름>`, `bun add -d`, `bun remove`    |
| 설치하지 않은 CLI 한 번 실행    | `bunx <이름>`                                   |
| 일회성 스크립트                 | `bun <파일.ts>`. 빌드나 ts-node가 필요 없다     |
| 테스트를 새로 쓸 때             | `bun:test`와 `bun test`. Jest, Vitest는 안 쓴다 |
| 왜 설치됐는지 찾기              | `bun why <이름>`                                |

- **스크립트는 `bun run`으로 부른다.** `bun build`와 `bun test`는 `package.json`의 스크립트가 아니라 Bun 내장 명령이다.
- **런타임:** `bunfig.toml`의 `[run] bun = true`가 next, eslint, tsc까지 Bun으로 실행한다.
- **사이트 코드:** `src/`는 브라우저와 Next.js가 쓰므로 `Bun.*` API를 넣지 않는다.
- **설치 스크립트:** Bun은 의존성의 postinstall을 막는다. 꼭 필요할 때만 `bun pm trust <이름>`으로 허용한다.

Pre-commit hooks run automatically via Husky + lint-staged (Prettier → ESLint → tsc on staged files). Commit messages must follow Conventional Commits (commitlint).

## MCP 도구

`.mcp.json`에 세 서버가 있다. 이 폴더에서 세션을 시작해야 올라온다. 셸 검색보다 먼저 쓴다.

| 하려는 일                                     | 쓸 도구                                                          |
| --------------------------------------------- | ---------------------------------------------------------------- |
| 어디 있는지 모르는 동작이나 개념 찾기         | codemap-search `search`                                          |
| 정확한 문자열, 파일 경로 찾기                 | codemap-search `grep`, `find`                                    |
| 소스 읽기                                     | codemap-search `read` (`view=definitions`는 개요만)              |
| 심볼의 정의, 호출하는 곳 찾기                 | serena `find_symbol`, `find_referencing_symbols`                 |
| 이름 바꾸기, 심볼 단위로 고치기               | serena `rename_symbol`, `replace_symbol_body`                    |
| 파일 하나의 타입 오류 확인                    | serena `get_diagnostics_for_file`                                |
| `src/components/atoms`에 넣을 shadcn 컴포넌트 | shadcn `search_items_in_registries`, `get_add_command_for_items` |

1. 세션에서 처음 쓸 때 codemap-search와 serena의 `initial_instructions`를 한 번씩 부른다.
2. 여러 곳에서 쓰는 함수를 고치기 전에 `find_referencing_symbols`로 호출하는 곳을 확인한다.
3. 방금 고친 파일은 `search` 색인에 늦게 반영된다. `grep`이나 `read`로 확인한다.
4. shadcn이 알려 준 설치 명령은 Bun으로 실행한다(`bunx --bun shadcn@latest add ...`).
5. 서브에이전트에게 코드 작업을 맡길 때도 이 순서를 알려 준다.

셸(`rg`, `ast-grep`)은 이 도구들이 다루지 않는 일에만 쓴다. `node_modules` 조사나 개수 세기가 그렇다.

## Architecture

**Next.js 16 App Router**, TypeScript strict mode, 정적 export. 설정과 린트 룰은 `buzzle-landing`을 정본으로 삼되, GitHub Pages 제약에 맞게 서버 의존 항목만 뺐다.

### 정적 export 제약

`next.config.ts`의 `output: 'export'`가 전제다. GitHub Pages에는 Node 런타임이 없으므로 다음은 쓸 수 없다:

- Route Handler / Server Action
- `rewrites`, `redirects`, `headers` (CSP는 여기서 못 건다)
- ISR, `revalidate`
- `next/image` 최적화 (`images.unoptimized: true`)

`trailingSlash: true`로 두어 `out/about/index.html`이 생성되고, Pages에서 `/about` URL이 동작한다.

### Route Groups

| Group    | Paths                   | Notes                                                   |
| -------- | ----------------------- | ------------------------------------------------------- |
| `(main)` | `/`                     | three.js 3D 단편 영화. 항상 자동 재생된다(DESIGN.md §8) |
| `(sub)`  | `/about`                | 자기소개, 학력                                          |
| `(blog)` | `/blog`, `/blog/[slug]` | 마크다운 기반 블로그                                    |

### 블로그

`content/posts/*.md` 한 파일이 글 하나이고 파일명이 slug다. `src/utils/posts.ts`가 `gray-matter`로 frontmatter를, `marked`로 본문을 빌드 시점에 처리하고 `generateStaticParams`가 페이지를 뽑는다.

frontmatter의 `date`는 따옴표가 없으면 YAML이 Date 객체로 바꾸므로, `toDateString`이 읽는 지점에서 문자열로 정규화한다. 정렬·포맷이 전부 문자열을 전제하기 때문에 이 한 곳에서 막는다.

본문 스타일은 `@tailwindcss/typography`의 `prose`다. 플러그인 기본값은 인라인 코드 앞뒤에 백틱을 문자로 붙이는데, 이를 지우는 규칙은 `globals.css`에서 **레이어 밖**에 둬야 한다. `@layer base`에 적으면 특이도와 무관하게 플러그인 쪽이 이긴다.

### Component Organization (Route Co-location + Atomic Design)

도메인별 컴포넌트는 해당 라우트 디렉토리에 co-locate 한다. 여러 라우트가 함께 쓰는 것만 `src/components/`에 둔다.

```
src/app/(main)/
  page.tsx                                # Server Component (Template만 import)
  components/
    templates/HomeTemplate.tsx            # organisms 조합
    organisms/HeroSection.tsx             # 섹션 단위
```

**공유 컴포넌트** (`src/components/`):

- `atoms/button.tsx` — shadcn/ui 프리미티브. 구조 룰 면제 대상이다.
- `molecules/` — SectionHeading, WorkCard, TimelineItem, StackRow, Footer
- `organisms/Header/` — 모든 라우트가 쓰는 헤더

Pages import one Template and render it:

```tsx
const Page = () => <SomeTemplate />;
export default Page;
```

### 정적 데이터

`no-static-array-map` 규칙 때문에, 같은 파일에서 선언한 모듈 스코프 배열은 JSX에서 `.map()` 할 수 없다. 포트폴리오 데이터(작업물, 연혁, 스택, 프로필)는 전부 `src/constants/`에 두고 import 해서 렌더한다. 이력을 고칠 일이 생기면 컴포넌트가 아니라 이쪽을 본다.

### State Management

`src/stores/themeModel.ts`의 Zustand store가 라이트/다크 상태를 localStorage에 저장한다. `skipHydration: true`이므로 `src/hooks/useTheme.ts`가 마운트 후 수동으로 `rehydrate()` 한다.

DOM 반영은 `useThemeModel.subscribe()`로 처리하고, 구독을 rehydrate보다 **먼저** 건다. 순서를 뒤집으면 저장된 라이트 모드가 적용되기 전에 다크 클래스가 한 프레임 남는다.

`src/app/layout.tsx`의 `THEME_BOOTSTRAP` 인라인 스크립트가 첫 페인트 전에 저장값을 적용해 깜빡임을 없앤다. 서버 마크업은 항상 `class="dark"`로 나가므로, 라이트 사용자만 이 스크립트가 클래스를 떼어낸다.

### Styling

Tailwind CSS v4 + shadcn/ui (new-york, neutral base). 디자인 토큰은 `src/styles/globals.css`의 `@theme static`에 있고, 시그니처 컬러는 `#00aaff`다. 커스텀 유틸리티(`bg-dot-grid`, `bg-brand-glow`)는 `@layer utilities`가 아니라 `@utility` 디렉티브로 등록해야 `eslint-plugin-better-tailwindcss`가 인식한다.

홈 영화를 고칠 때는 `film-craft` 스킬을 먼저 읽는다. SVG는 `@svgr/webpack`으로 React 컴포넌트로 가져온다.

### Path Alias

`@/*` maps to `./src/*`.

## Deployment

`main`에 푸시하면 `.github/workflows/deploy.yml`이 lint → type-check → build → Pages 업로드를 순서대로 돌린다. 어느 게이트든 실패하면 배포하지 않는다. 로컬에서 수동 배포하는 경로는 없다.
