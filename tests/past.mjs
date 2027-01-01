// 레포의 자료를 한 해까지만 잘라 준다(update301). 로드맵 시험은 2026년 편람을 본으로 짜는데, 새 학기 편람을 받으면 개설 기록(offers.json)과 강의 언어(lecture_lang.json)에 그 학기가 더해져
// '최근 3년에 열린 과목'이 바뀐다. 그대로 두면 코드는 같은데 편람이 열린 날 시험이 깨진다.

/** 개설 기록이나 강의 언어 data 에서 last 해까지의 학기만 남긴다. 그때까지 열린 적이 없는 과목은 뺀다 */
export function past(data, last = 2026) {
  const in_ = (t) => Number(t.slice(0, 4)) <= last;
  if (!Array.isArray(data.terms)) return { ...data, terms: Object.fromEntries(Object.entries(data.terms).filter(([t]) => in_(t))) }; // 강의 언어: 학기 → { 번호: 글 }
  const n = last - Number(data.years[0]) + 1, cut = ([grade, one, two, cls, ...rest]) => [grade, one.slice(0, n), two.slice(0, n), cls, ...rest.map((x) => x.slice(0, n))]; // 한 해에 한 글자
  const rows = Object.entries(data.courses).map(([code, c]) => [code, cut(c)]).filter(([, [, one, two, , ...rest]]) => [one, two, ...rest].some((x) => x.includes("1")));
  return { ...data, terms: data.terms.filter(in_), courses: Object.fromEntries(rows) };
}
