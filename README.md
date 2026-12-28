# 세종시 아파트 TOP10

국토교통부 실거래가로 보는 세종시 아파트 매매·전세·월세 TOP10 대시보드입니다.
단지 정보, 시세 추이, 생활 인프라, 주변 상권을 함께 보여줍니다.

## 실행

1. [Node.js](https://nodejs.org) 20.12 이상을 설치합니다. 추가 패키지는 필요 없습니다.
2. `.env.example`을 `.env`로 복사하고 공공데이터포털 인증키를 넣습니다.
3. `node server.js`를 실행하고 http://localhost:3600 을 엽니다. (Windows는 `시작.bat`)

## 공공데이터포털 활용신청

| API | 용도 |
|---|---|
| 국토교통부 아파트 매매 실거래가 상세 자료, 전월세 실거래가 자료 | TOP10, 시세 (필수) |
| 국토교통부 건축HUB 건축물대장정보 서비스 | 단지 정보 (필수) |
| 소상공인시장진흥공단 상가(상권)정보 | `data/stores.json` 갱신 |
| [단지 목록](https://www.data.go.kr/data/15057332/openapi.do), [기본 정보](https://www.data.go.kr/data/15058453/openapi.do), [공용관리비](https://www.data.go.kr/data/15057937/openapi.do), [개별사용료](https://www.data.go.kr/data/15059469/openapi.do) | 관리비, 난방, 시공사 (선택, 실제 응답으로는 미검증) |

상가·시설 데이터 갱신: `node scripts/update-data.js`

기본 실거래 자료(`data/seed`) 갱신: `node scripts/make-seed.js`

## 공개 웹페이지 (GitHub Pages)

https://shl0202.github.io/sejong-apt-top10/

서버와 API 키 없이 열리도록 최근 3년 자료를 `docs/`에 미리 담아 둔 버전입니다. 자료는 자동으로 갱신되지 않으며, `공개페이지_업데이트.bat`을 실행하면 최신 자료로 다시 만들어 올립니다.

## 출처

- 실거래가, 건축물대장: 국토교통부 (공공데이터포털)
- 상가업소: 소상공인시장진흥공단
- 지도와 시설 위치(`data/osm.json`, `data/office-area.json`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL

참고용 자료이며 법적 효력이 없습니다.

## 동별·단지별 보기와 인쇄

- **전체 / 동별 / 단지별** 버튼을 누르고 동과 단지를 목록에서 골라 순위 범위를 좁힙니다. 단지별은 그 단지의 거래를 한 건씩 보여 줍니다.
- **인쇄**는 A4 세로 화면으로 바꿔 인쇄 창을 엽니다.
- **PDF 다운로드**는 파일을 바로 저장합니다. 파일을 만들 수 없는 기기에서는 인쇄 창의 "PDF로 저장"을 안내합니다.

## 자동 업데이트

윈도우 작업 스케줄러의 "세종 아파트 TOP10 자동 업데이트"가 매주 월요일 오전 9시에 `scripts/auto-update.js`를 실행합니다. 그 시각에 컴퓨터가 꺼져 있었으면 다음에 켜고 로그인한 뒤 실행합니다. 결과는 `cache/auto-update.log`에 남습니다.
