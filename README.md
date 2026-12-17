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

## 웹사이트로 배포 (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/shl0202/sejong-apt-top10)

배포 화면에서 `DATA_GO_KR_KEY`에 인증키를 입력합니다. 키는 GitHub에 올리지 마세요.

## 출처

- 실거래가, 건축물대장: 국토교통부 (공공데이터포털)
- 상가업소: 소상공인시장진흥공단
- 지도와 시설 위치(`data/osm.json`, `data/office-area.json`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL

참고용 자료이며 법적 효력이 없습니다.
