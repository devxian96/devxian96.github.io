#!/bin/bash
# 지정한 시각의 정지 화면을 찍어 한 장에 모은다.
# 사용: [MOBILE=1] [URL=http://localhost:3000/] sheet.sh <cozzle 브라우저 탭 번호> <출력.png> <초> [초 ...]
set -euo pipefail

if [ $# -lt 3 ]; then
	echo "사용: [MOBILE=1] sheet.sh <탭> <출력.png> <초> [초 ...]" >&2
	exit 2
fi

tab=$1
out=$2
shift 2
url=${URL:-http://localhost:3000/}
files=()

if [ -n "${MOBILE:-}" ]; then
	cozzle browser device mobile --tab "$tab" >/dev/null
	# 사용자가 보는 탭이다. 중간에 실패해도 화면 크기를 되돌린다.
	trap 'cozzle browser device fit --tab "$tab" >/dev/null' EXIT
fi

cozzle browser open "${url}?t=1" --tab "$tab" >/dev/null
sleep 3

for second in "$@"; do
	cozzle browser eval --tab "$tab" "(() => {
		const range = document.querySelector('.film-range');
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(range, '$second');
		range.dispatchEvent(new Event('input', { bubbles: true }));
		return 1;
	})()" >/dev/null
	sleep 0.7
	files+=("$(cozzle browser screenshot --tab "$tab" | sed -n 's/^path: //p')")
done

uv run -q --no-project --with pillow python - "$out" "${files[@]}" <<'PY'
import sys
from PIL import Image

shots = [Image.open(path).convert('RGB') for path in sys.argv[2:]]
wide = shots[0].width > shots[0].height
if wide:
    # 사이트 머리글과 조작부를 잘라 그림만 남긴다.
    shots = [shot.crop((0, int(shot.height * 0.066), shot.width, int(shot.height * 0.938))) for shot in shots]
width, columns = (480, 4) if wide else (330, 6)
shots = [shot.resize((width, round(shot.height * width / shot.width))) for shot in shots]
columns = min(columns, len(shots))
height = shots[0].height
sheet = Image.new('RGB', (width * columns, height * -(-len(shots) // columns)))
for index, shot in enumerate(shots):
    sheet.paste(shot, (index % columns * width, index // columns * height))
sheet.save(sys.argv[1])
PY

echo "$out"
