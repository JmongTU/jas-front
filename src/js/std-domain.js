/**
 * 도메인 화면 표시명 : 도메인 분류명 + 길이
 *   공통 표준 도메인명(금액N15 · 연월일C8)은 분류명(금액)과 데이터 길이(15)로 다시 만들어 '금액(15)' 로 보여 준다
 *   - 소수점이 있으면 '가격(9,2)', 길이가 없는 타입(TEXT · TIMESTAMP 등)은 '내용' 처럼 분류명만
 *   - 분류명이 없는 자체 표준 도메인은 도메인명(일자)에 같은 방식으로 길이를 붙인다
 *   - row : { dmnNm, dmnClNm, dataLen, dataScale } (조회 응답의 도메인 · 용어 행)
 */
/* 목록 건수 : 서버가 준 전체 건수(totalCnt). 화면에 받은 행이 그보다 적으면 '받은 / 전체' (공통 표준은 1,000건까지 받는다) */
/* 수정일자 기본 기간 : 한 달 전 ~ 오늘 ('YYYY-MM-DD', 로컬 날짜) */
export function recentMonth() {
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    const from = new Date(today);
    from.setMonth(from.getMonth() - 1);
    return { fromDt: ymd(from), toDt: ymd(today) };
}

export function listCount(rows) {
    const total = Number(rows[0]?.totalCnt ?? rows.length);
    return rows.length < total ? `${rows.length.toLocaleString()} / ${total.toLocaleString()}` : total.toLocaleString();
}

export function dmnLabel(row) {
    if (!row) return '';
    const name = row.dmnClNm || row.dmnNm || '';
    if (!name || row.dataLen == null || row.dataLen === '') return name;
    const scale = row.dataScale != null && row.dataScale !== '' && Number(row.dataScale) > 0 ? `,${row.dataScale}` : '';
    return `${name}(${row.dataLen}${scale})`;
}

/** 원래 도메인명이 표시명과 다르면 마우스를 올렸을 때 보여 줄 안내 */
export function dmnTitle(row) {
    return row?.dmnNm && row.dmnNm !== dmnLabel(row) ? `도메인명 : ${row.dmnNm}` : undefined;
}
