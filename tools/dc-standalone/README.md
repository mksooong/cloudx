# dc-standalone

Claude Design 캔버스 보드(`.dc.html`)를 브라우저에서 단독 실행되는 HTML 한 파일로 바꾸는 도구.

- `dc-standalone-runtime.js`: `{{ }}` 값, `<sc-if>`, `<sc-for>`, 이벤트, `<helmet>`, `class Component extends DCLogic`을 React 18로 그리는 실행기
- `build.py`: 보드 소스 + React + 실행기를 `index.html` 하나로 묶음

```bash
python3 build.py BOARD.dc.html OUT.html [--asset 원래경로=로컬파일 ...]
```

`--asset`으로 지정한 이미지는 data URI로 파일 안에 넣어요. `<dc-import>`(다른 보드 불러오기)는 지원하지 않아요.
`vendor/`의 React는 MIT 라이선스(`vendor/LICENSE-react.txt`)예요.
