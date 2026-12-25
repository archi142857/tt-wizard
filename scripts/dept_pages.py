"""'확인 필요' 줄의 시트에 있는 '학과 졸업요건' 버튼이 여는 쪽(update253).

전에는 앱이 과정의 출처 가운데 제목에 졸업, 내규, 이수규정, 요건이 든 첫 문서를 열었다. 출처에는 대학 공통 자료와 다른 학과 문서도 섞여 있어서
70개쯤 되는 과정이 학부대학의 교양 길잡이 PDF 나 스누지니를 열었고, 작물생명과학전공은 동물생명공학전공 쪽을, 미술대학은 음악대학 내규를 열었다. 그래서 과정마다 여는 쪽을 여기 적는다.

고르는 차례: 학과 홈페이지의 졸업 요건이나 이수 규정 쪽 → 교과과정 쪽 → 첫 화면. 학번마다 쪽이 나뉜 학과는 가장 새 학번 쪽이다(옆 메뉴에서 다른 학번으로 갈 수 있다).
첨부 파일 주소는 직접 열리지 않는 학교 홈페이지가 있어 되도록 쪽을 적는다. 건축학과는 홈페이지가 자동 열람을 막아 확인한 이수기준 파일을 그대로 둔다.
쪽이 옮겨 갔는지는 매달 요건을 점검할 때 같이 본다. 주소는 읽기 쉽게 한글로 적고, page() 가 앱에 넣을 꼴로 바꾼다. 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

from urllib.parse import quote

SNUC = "https://snuc.snu.ac.kr"  # 학부대학
ART = "https://art.snu.ac.kr/"
SNUTI = "https://snuti.snu.ac.kr/2026학번-졸업요건/"
ASIA = "https://asia.snu.ac.kr/학부규정/?mod=document&uid=319"
ARCHART = "https://archart.snu.ac.kr/undergrad/undergrad-apply/"
MUSIC = "https://music.snu.ac.kr/rule/"  # 과마다 내규 글 번호

PAGES: dict[str, str] = {
    # 간호대학, 경영대학
    "p-234741e0": "https://nursing.snu.ac.kr/education/undergraduate/curriculum",  # 간호학과
    "p-dc24e59c": "https://cba.snu.ac.kr/academics/undergraduate/graduation/requirements",  # 경영학과
    # 공과대학
    "p-1ff44350": "https://cuee.snu.ac.kr/sub4_1_a.php",  # 건설환경도시공학부
    "p-90504114": "https://architecture.snu.ac.kr/wp-content/uploads/2021/01/20220113_140640.pdf",  # 건축공학전공
    "p-a4068275": "https://architecture.snu.ac.kr/wp-content/uploads/2020/08/20260219_050506.pdf",  # 건축학전공
    "p-d75e8638": f"{SNUC}/이수규정/",  # 공과대학 광역
    "p-d8bff34e": "https://me.snu.ac.kr/학부-졸업규정/",  # 기계공학부
    "p-49fa7eeb": "https://ie.snu.ac.kr/undergrad_regulation/",  # 산업공학과
    "p-5754ebe4": "https://ere.snu.ac.kr/sub4_3_a.php",  # 에너지자원공학과
    "p-825e63cf": "https://nucleng.snu.ac.kr/community/notice?md=v&bbsidx=20368",  # 원자핵공학과
    "p-463194e6": "https://mse.snu.ac.kr/재료공학부-학번별-필수이수교과목-안내/",  # 재료공학부
    "p-121aa7bb": "https://ece.snu.ac.kr/academics/undergraduate/requirements",  # 전기·정보공학부
    "p-c91f696e": "https://naoe.snu.ac.kr/department/rule",  # 조선해양공학과
    "p-18cd75ef": "https://cse.snu.ac.kr/ko/academics/undergraduate/degree-requirements",  # 컴퓨터공학부
    "p-84fb4524": "https://aerospace.snu.ac.kr/undergraduate/requirements",  # 항공우주공학과
    "chem-bio-eng": "https://cbe.snu.ac.kr/cbe/bbs/BMSR00025/list.do?menuNo=300040",  # 화학생물공학부
    # 농업생명과학대학
    "p-3ba62abd": "https://are.snu.ac.kr/",  # 농업·자원경제학전공
    "animal-biotech": "https://anibiotech.snu.ac.kr/index.php?hCode=EDU_03_03_08",  # 동물생명공학전공
    "p-a7785a82": "https://bm.snu.ac.kr/학부교과과정/",  # 바이오소재공학전공
    "p-e2c4f272": "https://bse.snu.ac.kr/학사내규2026/",  # 바이오시스템공학전공
    "p-55a75f4e": "https://forest.snu.ac.kr/졸업요건/",  # 산림환경학전공
    "p-ff402de1": "https://vewd.snu.ac.kr/course/undergraduate/graduation-requirements",  # 산업인력개발학전공
    "p-a0fa364e": "http://smsys.snu.ac.kr/bbs/board.php?bo_table=s4_3&wr_id=4",  # 스마트시스템과학과
    "p-e202bbef": "https://fabio.snu.ac.kr/교과과정/",  # 식품생명공학전공
    "p-1b7a392b": "https://hort.snu.ac.kr/학사졸업/",  # 원예생명공학전공
    "p-ff570a3c": "https://abc.snu.ac.kr/응용생명화학전공-교과과정/",  # 응용생명화학전공
    "p-d65d42a1": "https://abc.snu.ac.kr/응용생물학전공-교과과정/",  # 응용생물학전공
    "p-1b7f1668": "http://agronomy.snu.ac.kr/",  # 작물생명과학전공
    "p-3d1bae16": "https://larse.snu.ac.kr/교과과정/",  # 조경학전공
    "p-d2e2af8f": "https://ageng.snu.ac.kr/학사/",  # 지역시스템공학전공
    "p-fb9a2ae0": "https://ris.snu.ac.kr/",  # 지역정보학전공
    "p-ee20a5ca": "https://snuems.snu.ac.kr/졸업요건/",  # 환경재료과학전공
    # 미술대학
    "p-b4a82d66": ART,  # 공예과 금속공예전공
    "p-278a95e3": ART,  # 공예과 도자공예전공
    "p-5c8ee76e": ART,  # 동양화과
    "p-7c104a63": ART,  # 디자인과 산업디자인전공
    "p-421f1331": ART,  # 디자인과 시각디자인전공
    "p-6a67f329": ART,  # 서양화과
    "p-1f9e8c1b": ART,  # 조소과
    # 사범대학
    "p-bf59d12c": "https://learning.snu.ac.kr/주전공/",  # 교육학과
    "p-41637bd4": "https://koredu.snu.ac.kr/졸업-정보/",  # 국어교육과
    "p-dcff7393": "http://germanedu.snu.ac.kr/",  # 독어교육과
    "p-9baede1b": "https://physed.snu.ac.kr/2025학번/",  # 물리교육과
    "p-2d920bdb": "https://french.snu.ac.kr/졸업/",  # 불어교육과
    "p-cae89602": "https://socialedu.snu.ac.kr/sub_department/major.php",  # 사회교육과
    "p-3b9c97b2": "https://biologyedu.snu.ac.kr/생물교육과-교육과정-운영-규정/",  # 생물교육과
    "p-ddda9e11": "https://mathed.snu.ac.kr/2025학년도-입학생/",  # 수학교육과
    "p-d569f217": "https://histoedu.snu.ac.kr/25학번부터/",  # 역사교육과
    "p-0975d7e3": "https://engedu.snu.ac.kr/03_sub/3c_sub02.php",  # 영어교육과
    "p-56afea81": "https://ethics.snu.ac.kr/sub_subject/course01.php",  # 윤리교육과
    "p-2249d85e": "https://tls.snu.ac.kr/new2/sub_department/curriculum.php",  # 융합학습과학전공
    "p-f61bbb8f": "https://earthedu.snu.ac.kr/",  # 지구과학교육과(이수규정 게시판은 학교 계정으로 로그인해야 열린다)
    "p-f17d6c49": "https://geoedu.snu.ac.kr/학부-졸업-기준/",  # 지리교육과
    "p-35c6807d": "https://sports.snu.ac.kr/교과과정/",  # 체육교육과
    "p-7e32b985": "https://chemedu.snu.ac.kr/학번별이수표/",  # 화학교육과
    # 사회과학대학
    "p-26c40934": "https://econ.snu.ac.kr/undergraduate/academic-information",  # 경제학부
    "p-b148f5f4": "https://socialwelfare.snu.ac.kr/ug-academics",  # 사회복지학과
    "p-b13fbed6": "https://sociology.snu.ac.kr/undergraduate/academic/",  # 사회학과
    "p-03aa5ef6": "https://psych.snu.ac.kr/undergrad/curriculum",  # 심리학과
    "p-d3470527": "https://communication.snu.ac.kr/학부/교과과정/이수규정/",  # 언론정보학과
    "p-bbf86688": "https://psir.snu.ac.kr/view/undergraduate/liberal-arts",  # 외교학전공
    "p-5235bf07": "https://psir.snu.ac.kr/view/undergraduate/liberal-arts",  # 정치학전공
    "p-58032f4f": "http://anthropology.or.kr/",  # 인류학과
    "p-259c8d96": "https://geog.snu.ac.kr/sub02/sub02.php",  # 지리학과
    # 생활과학대학
    "p-509f9c7c": "https://consumer.snu.ac.kr/졸업요건/",  # 소비자학전공
    "p-67f0f7cb": "https://foodnutrition.snu.ac.kr/졸업-이수-학점/",  # 식품영양학과
    "p-db64f2a8": "https://childfamily.snu.ac.kr/under_requirements/",  # 아동가족학전공
    "p-2c21b927": "https://clothing.snu.ac.kr/졸업요건/",  # 의류학과
    # 수의과대학, 약학대학
    "p-79fbff13": "https://vet.snu.ac.kr/prevet1/",  # 수의예과
    "p-ad49affe": "https://vet.snu.ac.kr/34124",  # 수의학과(본과 진입생 교과과정 및 졸업이수요건 안내)
    "p-11daf6a5": "https://snupharm.snu.ac.kr/졸업규정/",  # 약학과
    "p-e7ca2382": "https://snupharm.snu.ac.kr/졸업규정/",  # 제약학과
    # 음악대학
    "p-3948b64e": f"{MUSIC}8",  # 관현악과 관악전공
    "p-63dea661": f"{MUSIC}9",  # 관현악과 현악전공
    "p-923b6f9e": f"{MUSIC}10",  # 국악과 기악전공
    "p-13df6045": f"{MUSIC}10",  # 국악과 성악전공
    "p-f76a4a1c": f"{MUSIC}10",  # 국악과 이론전공
    "p-f3e53a1e": f"{MUSIC}10",  # 국악과 작곡전공
    "p-4ccd7012": f"{MUSIC}10",  # 국악과 지휘전공
    "p-2bae4102": f"{MUSIC}4",  # 성악과
    "p-8bc02fbf": f"{MUSIC}6",  # 음악학과
    "p-a0bdc6e6": f"{MUSIC}5",  # 작곡과 작곡전공
    "p-101b786d": f"{MUSIC}5",  # 작곡과 지휘전공
    "p-085d9249": f"{MUSIC}7",  # 피아노과
    # 의과대학, 치의학대학원
    "p-5881562d": f"{SNUC}/이수규정/",  # 의예과
    "p-fccadae3": "https://medicine.snu.ac.kr/fnt/bbm/bbs/selectBoardArticleView.do?nttId=24355",  # 의학과
    "p-a346f2bb": "https://dentistry.snu.ac.kr/fnt/bbm/bbs/selectBoardArticleView.do?nttId=14",  # 치의학과 학사과정
    # 인문대학
    "p-db3fc74e": ARCHART,  # 고고학전공
    "p-0ec7f3f7": ARCHART,  # 미술사학전공
    "p-44f16156": "https://koreanhistory.snu.ac.kr/졸업/",  # 국사학과
    "p-b1cc35e9": "https://koreanhistory.snu.ac.kr/졸업/",  # 한국사학전공
    "p-3e203121": "https://korean.snu.ac.kr/졸업요건/",  # 국어국문학과
    "p-2408e57e": "https://russian.snu.ac.kr/졸업이수규정/",  # 노어노문학과
    "p-b9aaeb80": "https://german.snu.ac.kr/공지사항/list/?category1=졸업&mod=document&uid=1186",  # 독어독문학과
    "p-73756aa5": ASIA,  # 동남아시아언어문명전공
    "p-1bcbd6fe": ASIA,  # 서아시아언어문명전공
    "p-8af8eacd": ASIA,  # 인도언어문명전공
    "p-ef30f28f": ASIA,  # 일본언어문명전공
    "p-89f20073": "https://asianhistory.snu.ac.kr/학부전공-이수표준/",  # 동양사학과
    "p-c43beb02": "https://asianhistory.snu.ac.kr/학부전공-이수표준/",  # 동양사학전공
    "p-60140ad3": "https://meehak.snu.ac.kr/졸업이수요건/",  # 미학과
    "p-1d91d72d": "https://www.snufrance.com/home/college/major.asp",  # 불어불문학과
    "p-3f49cad7": "https://whistory.snu.ac.kr/졸업/",  # 서양사학과
    "p-5e5648a7": "https://whistory.snu.ac.kr/졸업/",  # 서양사학전공
    "p-a9188efc": "https://spanish.snu.ac.kr/graduation-major/",  # 서어서문학과
    "p-1f5bd1b5": "https://linguist.snu.ac.kr/교육/학부/이수규정/",  # 언어학과
    "p-9618364c": "https://english.snu.ac.kr/undergraduate/english-major/",  # 영어영문학과
    "p-26490b22": "https://religion.snu.ac.kr/?page_id=1968",  # 종교학과
    "p-e171f470": "https://snucll.snu.ac.kr/입학·전공진입/",  # 중어중문학과
    "p-4ad4be97": "http://phil.snu.ac.kr/board/html/menu3/sub03_1_3.html",  # 철학과
    # 자연과학대학
    "p-76162784": "https://physics.snu.ac.kr/academics/undergraduate/curriculum",  # 물리학전공
    "life-sciences": "https://biosci.snu.ac.kr/academics/curriculum/undergraduate",  # 생명과학부
    "p-58922b29": "https://www.math.snu.ac.kr/bbs/page.php?hid=criteria",  # 수리과학부
    "p-e5fab35c": "https://sees.snu.ac.kr/academics/undergraduate/curriculum-major",  # 지구환경과학부
    "p-3b4ed39d": "https://astron.snu.ac.kr/이수규정_2026학번/",  # 천문학전공
    "p-638ed6b5": "https://stat.snu.ac.kr/교과과정/학사과정/교과목-이수규정/2026학번/",  # 통계학과
    "p-38d77850": "https://chem.snu.ac.kr/academics/undergraduate/degree",  # 화학부
    # 학부대학, 첨단융합학부, 혁신공유학부
    "p-97f3ee92": f"{SNUC}/광역/",  # 학부대학 광역
    "p-41df1808": "https://cls.snu.ac.kr/졸업규정/",  # 자유전공학부
    "p-a758e356": "https://sdm.snu.ac.kr/학생설계주전공자유전공학부/",  # 학생설계전공(자유전공학부 주전공)
    "p-2cfbd5f9": "https://sdm.snu.ac.kr/학생설계복수전공서울대학교-2/",  # 학생설계전공(복수전공)
    "p-7fccc8d9": SNUTI,  # 디지털헬스케어전공
    "p-8a8be90a": SNUTI,  # 융합데이터과학전공
    "p-1643f5b3": SNUTI,  # 지속가능기술전공
    "p-76b45405": SNUTI,  # 차세대지능형반도체전공
    "p-c1c26b61": SNUTI,  # 혁신신약전공
    "p-8246d1cf": "https://advising.snu.ac.kr/교과인증과정/",  # 혁신공유학부 교과인증과정
    # 연합전공, 연계전공
    "p-558e07aa": f"{SNUC}/학부대학-주관-연합전공/계산과학/",  # 계산과학
    "p-526889bd": f"{SNUC}/학부대학-주관-연합전공/과학기술의학/",  # 과학기술의학
    "p-74c7d4dc": f"{SNUC}/학부대학-주관-연합전공/글로벌환경경영학/",  # 글로벌환경경영학
    "p-5f19ca61": "https://mot.snu.ac.kr/course_regulation/",  # 기술경영
    "p-71f38ec1": "https://cba.snu.ac.kr/academics/undergraduate/graduation/requirements",  # 벤처경영학
    "p-499f3ab6": f"{SNUC}/연합전공/",  # 영상매체예술
    "p-21e29be7": "https://imai.snu.ac.kr/academics/requirements/",  # 인공지능
    "p-4d92ea73": "https://ssai.snu.ac.kr/이수규정/",  # 인공지능반도체공학
    "p-85768b17": "https://isc.snu.ac.kr/졸업요건이수규정/",  # 정보문화학
    "p-17c61991": "https://ppe.snu.ac.kr/curriculum/",  # 정치-경제-철학
    "p-6861092c": "https://ppe.snu.ac.kr/curriculum/",  # 정치-경제-철학(연계)
    "p-282c121e": "https://aicom.snu.ac.kr/program",  # 지능형통신
    "p-993fb716": "https://cnp.snu.ac.kr/전공-소개/",  # 고전문헌학
    "p-4778b7c7": "https://performingarts.snu.ac.kr/공연예술학-연계전공-소개/",  # 공연예술학
    "p-431861ea": "https://sts.snu.ac.kr/전체-교과목-및-이수-규정/",  # 과학기술학
    "p-46b9fb4b": "https://finecon.snu.ac.kr/이수-요건/",  # 금융경제
    "p-fe1827e6": f"{SNUC}/연계전공/",  # 금융수학
    "p-97dd3e8a": f"{SNUC}/연계전공/",  # 뇌-마음-행동
    "p-f0f8e8fb": "https://easia.snu.ac.kr/이수규정/",  # 동아시아비교인문학
    "p-1d53fe3a": "https://spanish.snu.ac.kr/latinamerican-studies/",  # 라틴아메리카학
    "p-31f9ba48": "https://russian.snu.ac.kr/졸업이수규정-3/",  # 러시아학
    "p-17341675": "https://retail.snu.ac.kr/전공교과목/",  # 리테일
    "p-3b07cd3d": f"{SNUC}/연계전공/",  # 미국학
    "p-b68e4d7a": "https://filmstudies.snu.ac.kr/major_requirements/",  # 영화영상학
    "p-d1ae6cef": f"{SNUC}/학부대학-주관-연계전공/유럽지역학/",  # 유럽지역학
    "p-7c0ad312": "https://dsh.snu.ac.kr/이수규정/",  # 인문데이터과학
    "p-45680310": f"{SNUC}/학부대학-주관-연계전공/일본학/",  # 일본학
    "p-08f081c9": f"{SNUC}/연계전공/",  # 중국학
    "p-a1667980": f"{SNUC}/연계전공/",  # 통합창의디자인
    "p-b3d6648f": "https://koreanstudies.snu.ac.kr/이수요건/",  # 한국학
}


def page(pid: str) -> str | None:
    """과정의 쪽 주소. 한글은 %로 바꿔 적는다(앱이 그대로 브라우저에 넘긴다)"""
    return quote(PAGES[pid], safe=":/?&=") if pid in PAGES else None
