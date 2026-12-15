# data

이 폴더 자료의 조건은 루트 README '라이선스와 자료 조건' 표에 있습니다. 걷는 길에서 나온 파일의 조건은 여기에도 적습니다.

| 자료 | 파일 | 조건 |
| --- | --- | --- |
| 건물 사이 걷는 시간과 경로 모양. 캠퍼스 마법 지도 보행 그래프(OpenStreetMap 바탕)에 `graph_patch/` 를 더한 그래프 위에서 계산했습니다 | `travel.csv`, `travel_slope.csv`, `route_stats.csv`, `route_paths.json` | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright), © [캠퍼스 마법 지도](https://moreadorecampus.com/). 전문은 `../web/licenses/odbl.txt`, 자세한 것은 `magicmap/README.md` 에 있습니다 |
| 캠퍼스 둘레 버스와 셔틀 정류장 자리. 주요 거점(행정관 정류장)의 좌표로 씁니다(`../scripts/fetch_osm_stops.py`) | `osm_stops.geojson`, `hubs.csv` 의 `lat`, `lon`, `source` | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) |
| 경사를 반영한 값. 경사는 국토지리정보원 수치지형도로 구했습니다 | `travel_slope.csv`, `route_stats.csv` 의 `route_slope_min`, `slope_factor`, `minutes` | 위 조건에 더해 공공누리 제1유형 출처 표시를 따릅니다(`../web/licenses/kogl-type1.txt`) |
| 졸업 요건 탭 로드맵에 쓰는 개설 학기와 권장 학년, 권장 이수 학기, 선이수. 개설 학기와 권장 학년: 서울대학교 수강편람(2021~2026학년도). 권장 이수 학기: 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(학사)의 이수표준형태. 권장 이수 학기와 선이수: 서울대학교 첨단융합학부 홈페이지 전공교과목 이수체계도(2026), 서울대학교 화학생물공학부 홈페이지 교과과정 이수체계도(2026). 선이수: 서울대학교 생명과학부 홈페이지 학부 교과과정(2026), 서울대학교 교과과정(2024학년도 기준) 교과목 개요(학사), 생명과학부 전공 로드맵(2023학년도 2학기 기준, 만든 곳 표시 없음), 서울대학교 농업생명과학대학 학생회 전공로드맵(각 전공 사무실 검토, 2025년 1월), 서울대학교 학부대학 기초교양 수강편람(2026학년도 2학기), 서울대학교 수강편람의 비고(2025~2026학년도), 서울대학교 전기·정보공학부 홈페이지 선이수 지정 교과목 안내(2026), 서울대학교 노어노문학과 홈페이지 졸업이수규정(2026), 서울대학교 경제학부 홈페이지 선이수 교과목 지정 안내(2025), 서울대학교 첨단융합학부 홈페이지 선이수과목 지정 안내(2026), 서울대학교 교과과정(2024학년도 기준) 전공별 교과목(대학원)과 전공별 교과목(학사), 서울대학교 바이오소재공학전공 홈페이지 학부교과과정(2025), 서울대학교 사회복지학과 홈페이지 실습절차와 요건(2026), 서울대학교 역사교육과 홈페이지 학과내규(2026) | `requirements/offers.json`, `requirements/tracks.json` | 학교, 학생회 등의 자료에서 과목 번호, 학년, 학기, 교과구분과 과목의 앞뒤 관계만 옮겼습니다. 과목 이름, 해설 글, 표와 그림은 옮기지 않았습니다 |

웹 화면이 받는 `web/data/campus.json`(이동시간 행렬)과 `routes.json`(경로 모양)도 이 파일들로 만들어 같은 조건을 따릅니다.
