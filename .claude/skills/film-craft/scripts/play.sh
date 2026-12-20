#!/bin/bash
# 지정한 시각부터 실제로 재생하며 프레임률, 도착 시각, 콘솔 오류 수를 잰다. 셰이더 오류는 여기서만 드러난다.
# 사용: [URL=http://localhost:3000/] play.sh <cozzle 브라우저 탭 번호> <시작 초> [재생할 초, 기본 8]
set -euo pipefail

if [ $# -lt 2 ]; then
	echo "사용: play.sh <탭> <시작 초> [재생할 초]" >&2
	exit 2
fi

tab=$1
start=$2
span=${3:-8}
url=${URL:-http://localhost:3000/}

cozzle browser console --clear --tab "$tab" >/dev/null
cozzle browser open "${url}?t=${start}" --tab "$tab" >/dev/null
sleep 3
cozzle browser eval --tab "$tab" "(() => {
	document.querySelector('.film-toggle').click();
	window.__frames = 0;
	window.__since = performance.now();
	(function count() { window.__frames += 1; requestAnimationFrame(count); })();
	return 1;
})()" >/dev/null
sleep "$span"
cozzle browser eval --tab "$tab" "JSON.stringify({
	fps: Math.round(window.__frames / ((performance.now() - window.__since) / 1000)),
	width: document.querySelector('canvas').width,
	time: document.querySelector('.film-time').textContent,
})"
echo "콘솔 오류: $(cozzle browser console --tab "$tab" | grep -ciE 'error' || true)"
