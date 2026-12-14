# [최종] 화면

eyeCloudXOAR UX 개편 — [UIUX] 제안서 캔버스의 `최종` 페이지 › `[최종]` 보드 (2026-12-14 기준)

## 실행하기

**`standalone/index.html`을 브라우저로 열면 바로 실행돼요.** (더블클릭, 설치 필요 없음)
- 메뉴 이동, 티켓 그리드, 고급 필터, 상세, 통계·AI 요약, 로그 검색, 전체 메뉴(Ctrl K) 등이 캔버스와 같이 동작해요.
- 폰트(Noto Sans KR)만 인터넷에서 불러와요. 오프라인이면 기본 글꼴로 보여요.
- 1440×900 이상 화면 기준으로 디자인됐어요.

## 파일

| 파일 | 설명 |
|---|---|
| `standalone/index.html` | 단독 실행 파일 (React 18 + 보드 로직을 한 파일에 포함) |
| `Final-QuerySim-k8vd.dc.html` | 캔버스 원본 소스 (Claude Design 형식, 단독으로는 실행 안 됨) |
| `assets/logo-x.png` | 보드에 쓰인 로고 이미지 |

## 원본을 고친 뒤 다시 만들기

```bash
python3 tools/dc-standalone/build.py "design/최종/Final-QuerySim-k8vd.dc.html" "design/최종/standalone/index.html" \
  --asset "./assets/logo-x.png=design/최종/assets/logo-x.png"
```

캔버스 원본의 이미지 경로(`/_blob/...`)는 저장소 안 `assets/logo-x.png` 상대 경로로 바꿔 두었어요.
