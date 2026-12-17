# 바탕 지도 (지도 타일 대신)

10/1 사용자 결정: 앱·웹의 지도 바탕을 OpenStreetMap 타일 서버에서 받지 않고, 우리가 만든 자료 파일 하나(`data/basemap.json`)로 직접 그린다.

- 타일 서버를 안 써서 차단·비용 걱정이 없고 오프라인에서도 된다(OSM 공개 타일은 오프라인 저장 금지, 예고 없이 막을 수 있음)
- 벡터라 폰 고해상도 화면에서도 선명하다(OSM 타일은 256px 그림을 늘린다)
- 색·다크 모드를 우리 디자인으로 정한다(타일을 쓸 때는 다크 모드가 타일을 필터로 뒤집었다)
- 캠퍼스 건물 번호를 우리 규칙대로 띄운다(OSM 자료에는 번호가 든 캠퍼스 건물이 1개뿐)
- 그리는 코드는 `web/js/app.js` 의 `drawBasemap`(프론트엔드), 색은 `web/style.css` 의 `--map-*`(라이트·다크). 10/1 밤부터 화면에 들어갔다

## 자료와 출처

| 층 | 자료 | 출처·조건 |
|---|---|---|
| 건물, 도로면, 인도, 하천·호수 (등고선은 2026-11-03 에 뺐다: 아래 '등고선') | 국토지리정보원 수치지형도 1:5,000(2025) 도엽 37612018·019·028·029 (`data/topo/`. 원본은 저장소에 없다: `docs/topo.md`) | 공공누리 제1유형(출처 표시) |
| 캠퍼스 안 찻길·보행로·계단, 큰길 등급, 숲·잔디·공원 | OpenStreetMap (`data/osm_paths.geojson`, `data/osm_basemap.geojson`) | © OpenStreetMap contributors, ODbL. 이 층은 ODbL 로 공개(레포가 공개라 됨) |
| 캠퍼스 땅(어림 경계) | 캠퍼스 건물 좌표(`data/campus_buildings.csv`) 둘레 110 m 를 합쳐 다듬은 것 | — |

도로면은 모양이 수치지형도이고 큰길 색(등급)을 OSM 으로 정해서, OSM 을 쓴 다른 층(초록, 길 선)처럼 ODbL 이 그 층에 걸린다
(OSM 지침은 층마다 따진다. 같은 층에 OSM 과 다른 자료를 섞으면 그 층 전체). 층마다 출처는 파일 안 `src_layers` 에도 적는다(10/22).

지도 위에 늘 보이게 적는다: `© 국토지리정보원 · © OpenStreetMap` (OSM 쪽은 저작권 페이지 링크).

초록(숲·잔디·공원·운동장)은 `data/osm_basemap.geojson` 의 면을 쓴다(10/1 밤 사용자 PC 에서 받음, `green_approx: false`).
그 파일이 없으면 '캠퍼스·건물 둘레·도로·물이 아닌 땅'을 숲으로 어림한다(`green_approx: true`, 캠퍼스 안 잔디·공원은 안 나온다).

## 범위와 크기

- 범위 `bounds` = 도엽 네 장 전체(남 37.425, 서 126.925, 북 37.475, 동 126.975, 약 4.4 × 5.6 km). **지도는 이 밖을 보여 주면 안 된다**(빈 땅)
- 캠퍼스 땅에서 400 m 안은 자세히(건물 0.2 m·좌표 소수 6자리), 그 밖은 간단히(주택가 건물은 2.4 m 안쪽 틈을 메운 덩어리,
  1 m·소수 5자리)
- **등고선**: 2026-11-03 부터 넣지 않는다(법무 '그대로 갈 때' 1, 사용자 "내리자": 인터넷·휴대폰 지도에 1:5,000 등고선·표고값을 보이지 않는다.
  `docs/elevation_method.md` '높이 자료는 PC 에만'). 그 전 판은 `contour.minor`(5 m 주곡선)·`contour.index`(25 m 계곡선) 2,589줄을 넣었다.
  파일은 520 KB 에서 277 KB 로 줄었다. 등고선을 그리는 코드도 화면(프론트엔드 11/3, 디자인 117판)과 동선 지도 위젯(update88)에서 뺐다
- 크기(10/1 밤, OSM 숲·길 넣은 뒤): 508 KB, gzip 308 KB. 앱에는 들어가 있고(설치 파일 약 +3 %), 웹은 처음 한 번 받아 서비스 워커가 저장한다
- 참고: OSM 타일은 폰 화면 한 번에 256px 그림 12장 안팎이고, 확대·이동할 때마다 새로 받는다

## 파일 형식 (v1)

```jsonc
{
  "v": 1, "built": "2026-10-01",
  "bounds": [남, 서, 북, 동],                  // 위도·경도
  "src": ["국토지리정보원 …", "© OpenStreetMap contributors (ODbL)"],
  "green_approx": true,                        // 초록이 어림인지
  "area": {                                    // 면. 항목 하나 = [소수 자리(5|6), 바깥 고리, 구멍 고리...]
    "green": [...], "park": [...], "grass": [...], "pitch": [...],   // park·grass·pitch 는 OSM 자료가 있을 때만
    "campus": [...], "water": [...], "walk": [...],                   // walk = 인도(면)
    "road": [...], "road_secondary": [...], "road_primary": [...], "road_trunk": [...],
    "building": [...]
  },
  "line": {                                    // 선. 항목 하나 = [OSM highway 값, polyline(소수 5자리)]
    "road": [...],        // 캠퍼스 안 찻길(service·residential 등). 수치지형도 도로면에 없는 길
    "pedestrian": [...],  // 보행자 광장 길
    "walk": [...],        // 보행로(footway·path …)
    "steps": [...]        // 계단
  },
  // "contour" 는 2026-11-03 에 뺐다(위 '등고선')
  "src_layers": [         // 층마다 출처(10/22 더함). 모든 층이 한 번씩 나온다. 화면은 읽지 않는다
    {"src": "국토지리정보원 수치지형도(1:5,000, 2025) · 공공누리 제1유형", "layers": ["area.water", "area.walk", "area.building"]},
    {"src": "© OpenStreetMap contributors (ODbL)", "layers": ["area.green", "area.park", "area.grass", "area.pitch", "line.road", "line.pedestrian", "line.walk", "line.steps"]},
    {"src": "도로면 모양은 … 수치지형도 …, 큰길 등급은 © OpenStreetMap contributors (ODbL)", "layers": ["area.road", "area.road_secondary", "area.road_primary", "area.road_trunk"]},
    {"src": "서울대학교 캠퍼스맵 건물 좌표 둘레를 합쳐 어림한 경계", "layers": ["area.campus"]}
  ]                       // 초록이 어림(green_approx)이면 area.green 은 수치지형도 묶음에
}
```

고리·선은 Google polyline 이다(`web/js/engine.js` 의 `decodePolyline` 과 같은 방식에 자리수만 받는다).

```js
function decode(s, prec) {           // prec: 5 또는 6
  const out = [], f = 10 ** prec; let i = 0, lat = 0, lon = 0;
  while (i < s.length) {
    const v = [];
    for (let k = 0; k < 2; k++) { let sh = 0, r = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); v.push(r & 1 ? ~(r >> 1) : r >> 1); }
    lat += v[0]; lon += v[1]; out.push([lat / f, lon / f]);
  }
  return out;
}
```

## 그리는 법 (프론트엔드)

`web/js/app.js` 의 `drawBasemap` 이 아래 순서로 그린다(정확한 폭·배율 조건은 그 코드가 기준). 캔버스 한 장 대신 타일로 그리는 것은 아래 '타일로 그리기'.

1. 초록 → 공원·잔디 → 캠퍼스 땅(테두리 1.2px) → 운동장
2. 등고선: 자료에 있을 때만(2026-11-03 부터 없다). 주곡선 0.7px(배율 15.75 이상에서만), 계곡선 1.1px. 배율 17 이상이면 계곡선 가운데에 높이 숫자
3. 물 → 인도(면) → 도로면(테두리 0.9px) → 큰길 색 도로면(secondary → primary → trunk)
4. 선: 찻길 테두리 → 보행자 길 테두리 → 찻길 → 보행자 길 → 보행로 → 계단
5. 건물(테두리 0.8px)
6. 그 위: 경로선·핀·구간 라벨(지금 앱 그대로) → 건물 번호

선 폭은 미터로 정하고 배율이 바뀔 때마다 픽셀로 바꾼다: `px = max(최소 px, 폭 m / m_per_px)`,
`m_per_px = 156543.034 · cos(위도) / 2^배율`.

보행로·계단은 옅은 회색 점·사다리로, 많이 확대했을 때만 그린다(사용자 결정 10/1 밤, "주황 점선이 너무 많아 시선을 빼앗는다"):
산길 15 이상, 캠퍼스 안 보행로 15.5 이상, 계단 16.25 이상.

### 건물 번호 (사용자 결정 10/1)

- **수업이 있는 날(시간표를 보여 줄 때)**: 그날 수업 건물의 번호만. 핀 옆에 붙이고 겹쳐도 숨기지 않는다. 많이 확대하면(17.25 이상) 이름도
- **수업이 없는 날**: 모든 건물 번호(배율 15.5 이상). 화면에서 겹치면 뒤의 것을 숨기고(핀·구간 라벨 자리도 비운다), 화면 가장자리에
  걸리는 것도 숨긴다. 17.25 이상이면 이름도
- 번호·이름·좌표는 지금처럼 `campus.json` 의 `buildings`([이름, 위도, 경도]). 120px 를 넘고 띄어쓰기가 없는 이름 다섯 동(83·84·105-1·312·314)은
  넷째 값에 두 줄로 나눈 이름(`"인문사회계\n멀티미디어강의동"`, `scripts/export_web.py` 의 `NAME_BREAKS`, 디자인 117판, update88)

### 빈 땅이 안 보이게 (사용자 결정 10/1)

- `maxBounds` = `bounds`, `maxBoundsViscosity: 1`
- 최소 배율 = `max(getBoundsZoom(캠퍼스 범위, false), getBoundsZoom(bounds, true))` — 화면이 늘 자료 범위 안에 든다
- 폰·태블릿은 캠퍼스 전체가 한 화면에 들어온다. 아주 넓은 컴퓨터 전체 화면(가로 4.4 km 넘게 보이는 비율)에서는 캠퍼스 위아래가
  조금 잘리고 끌어서 본다. 더 넓히려면 도엽 37612017·37612027(서쪽), 37612020·37612030(동쪽)을 더 받아 `data/topo/`(PC 에만 둔다) 에 넣고 다시 만든다

### 색

`web/style.css` 의 `--map-*`. 디자인 규칙의 지도 토큰으로 정한다. 시작은 백엔드 시안: OSM 기본 지도 구조
(땅·학교 땅·건물·숲·물, 흰 길 + 테두리, 등급 색 큰길)에 TT Wizard 느낌을 조금 섞은 것:
캠퍼스 땅 연보라(앱 바탕 `#EEF0FF` 계열), 차가운 회색 건물, 파랑 쪽 물, 남색 건물 번호(`--tt-deep-navy`), 다크 모드 따로.

### 타일로 그리기 (백엔드 update156)

사용자 11/28 "지금 지도 최적화가 필요해보여. 너무 느리고 버벅임". 그림 규칙(위 차례·폭·색, `drawBasemap`)은 그대로 두고 언제·어디를 그릴지만 바꾸는
모듈 `web/js/basemap.js` 를 더했다. 화면이 `BaseMap`(캔버스 한 장) 대신 이 층을 쓰면 들어간다(프론트엔드 `app.js`, 아래 '붙이는 법').

- 캔버스 한 장(화면 + 둘레 10%)은 그 밖으로 끌 때마다(끌기 한 번에 4~6번)와 손을 뗄 때마다 바탕 전체를 다시 그렸다. 돌린 지도는 대각선 정사각형이라
  전체 화면 지도에서 1930×1930 화소였다. 타일은 256px(CSS) 한 장씩 한 번 그리고, 옮길 때는 새로 보이는 타일만 그린다.
- 새 타일은 줄에 넣고 화면 가운데에 가까운 것부터 그린다. 지도가 움직이는 동안은 프레임을 그린 뒤 한 장씩(손가락을 따라가는 프레임이 먼저), 멈추면 12 ms 씩.
- 배율은 지도의 `zoomSnap`(0.25) 단계마다 그 배율로 그린다(Leaflet 은 정수로 반올림해서 0.25 단계 사이를 늘이고 줄인다). 선 폭·점선과 보행로·계단이
  나오는 배율(15, 15.5, 16.25)이 캔버스 한 장일 때와 같다. 새 배율의 타일을 다 그릴 때까지 마지막으로 다 그린 배율의 타일을 늘이거나 줄여 남긴다.
- 두 손가락으로 배율을 바꾸는 동안은 타일을 새로 만들지 않고 지금 타일을 늘이거나 줄인다. 손을 떼면 그 배율로 그린다.
- 돌릴 수 있는 동안(`map._rotOn`)은 화면 가운데를 둘러싼 원을 덮는 범위, 둘레 96px 를 더 그려 둔다. 이웃 타일과 1px 겹쳐 늘이는 동안 틈이 보이지 않는다.
- 첫 화면의 타일, 자료가 왔을 때·라이트·다크가 바뀔 때(`refresh()`) 화면에 걸린 타일은 바로 그린다(캔버스 한 장일 때처럼 한 번에 보이게).
- 요일을 바꾸면 화면이 애니메이션 없이 `fitBounds` 를 몇 번 한다. Leaflet 은 그때 타일을 다 버리는데, 이 층은 그린 타일을 남겨 같은 배율이면 다시 쓴다.
- 화소 배수는 캔버스 한 장일 때와 같다(화면 배수, 2 까지). 그림 비교(폰 412×915, 2.625배): 돌리기·끌기·확대·축소·다크 뒤 화면이 같다(경계 화소만 다름).
- 시험: `tests/basemap_runner.mjs`(배율 단계, 돌린 지도의 범위, 남길 타일, 그리기 줄 차례, 다시 그리기).

붙이는 법(`app.js`): `import { baseTiles } from "./basemap.js"` 뒤

```js
const base = baseTiles(L, { draw: (ctx, v) => drawBasemap(ctx, v.map, v.bounds, v.m), lat: 37.46 }); // lat: 선 폭을 셈할 위도(타일마다 같게)
if (dataBounds) base.setDataBounds(dataBounds);
base.addTo(map);              // makeMap 의 new BaseMap().addTo(map) 자리. turnRenderers 가 돌기 시작할 때 부르는 base._update() 도 그대로 된다
// loadBasemap: mp.base.redraw() → mp.base.setDataBounds(dataBounds).refresh()
// 라이트·다크: mp.base.redraw() → mp.base.refresh()
```

`view` 는 `drawBasemap(ctx, map, b, m)` 이 쓰는 꼴 그대로다(`map.getZoom()` = 타일 배율, `map.getPixelOrigin()` = (0, 0),
`map.getCenter().lat` = `lat`, `b.min` = 타일 왼쪽 위의 화소 좌표, `b.getSize()` = 257×257).

## 간행심사 표시

간행심사를 받은 지도에는 간행연도, 심사기관, 심사한 날짜, 심사번호를 적는다(법무 2026-12-16). 값은 코드가 아니라 자료 `data/map_review.json` 에 둔다(update199):

```json
{"year": "2026", "by": "심사기관 이름", "on": "2026년 1월 2일", "no": "2026 심사필(000호)"}
```

- 넷 다 결과 통지서에 적힌 글자 그대로 적는다. `scripts/export_web.py` 가 `campus.json` 의 `map_review` 로 싣고, 빠지거나 꼴이 다른 값이 있으면 멈춘다. 파일이 없으면 표시도 없다.
- 화면은 자료 출처의 `지도` 줄에 넷을 다 적고, 크게 보는 지도의 출처에는 번호만 더한다. 작은 지도와 홈 화면 위젯은 그대로다.
- 앱은 켤 때 `campus.json` 을 웹에서 받으므로 앱을 새로 내지 않아도 값이 보인다. 안드로이드 앱의 바탕 지도(`basemap.json`)는 앱에 넣은 것이다. 그래서 새로 심사받은 지도로 바꿀 때는
  옛 지도를 쓰는 앱에 새 번호가 보이지 않게, 이 열쇠를 그대로 바꾸지 말고 지도 파일에 같이 싣는 쪽으로 고친다.

## 앱·웹

- 웹: `export_web.py` 가 `web/data/basemap.json` 으로 복사, 서비스 워커가 처음 설치 때 저장(`SHELL`)
- 안드로이드 앱: 앱에 넣은 것만 쓴다(`app/src/native.js` 의 `BUNDLED_ONLY`). 거의 안 바뀌어서 실행마다 받지 않는다. 새 판은 앱 업데이트로
- 아이폰 앱: 이 파일과 길(`routes.json`)을 앱에 넣지 않고 켤 때마다 웹에서 받는다(`fetchMap`, update213. 까닭은 `docs/app.md` 'TestFlight 에 올리기').
  이미 깔린 앱도 사이트의 새 파일을 읽으므로 꼴을 바꾸면 깨진다: 꼴을 바꿀 때는 파일 이름을 새로 짓는다
- 화면은 바깥 지도 타일(OSM)을 부르지 않는다. 앱의 OSM 타일용 User-Agent 꼬리표도 뗐다

## 다시 만들기

```
python scripts/fetch_osm_basemap.py   # (인터넷 되는 PC) OSM 숲·잔디·공원 면과 길 → data/osm_basemap.geojson
                                      # 다섯 번에 나눠 받고, 실패하면 다시 돌리면 된다(받은 조각은 건너뜀)
python scripts/basemap.py             # → data/basemap.json (shapely, pyproj, pyshp 필요: requirements.txt)
```

수치지형도 SHP 중 바탕 지도용 층(도로경계 `A0010000`, 인도 `A0033320`, 하천·호수 `E0010001`·`E0032111`·`E0052114`)은
1:5,000 도엽(`N3*`)만 레포에 올린다(`.gitignore`). 수치지형도가 새로 나오거나 OSM 자료를 다시 받으면 두 줄을 다시 돌리고
`data/basemap.json` 을 커밋한다. 테스트: `tests/test_basemap.py`.

### 보기

```
python scripts/export_web.py
python -m http.server 8000 -d web
```

http://localhost:8000 에서 시간표를 만들고 지도를 본다(수업이 없는 요일을 고르면 모든 건물 번호).
