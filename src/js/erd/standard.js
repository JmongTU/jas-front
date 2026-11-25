/**
 * ERD 와 표준사전 연동 (서버 ErdStandardService 와 같은 규칙)
 *
 *   표준에 맞는 컬럼 : 물리명이 프로젝트 표준용어의 영문약어명(대소문자 · 앞뒤 공백 무시)과 같고, 타입 · 길이가 그 용어의 도메인과 같은 컬럼.
 *   도메인 타입이 없는 용어와 FK 컬럼(부모 키를 따라간다)은 이름만 본다.
 *   표준에 맞지 않는 컬럼은 브랜치에는 저장할 수 있지만 main 에는 저장 · 머지할 수 없다. (최종 판단은 서버가 한다)
 *   프로젝트에 표준용어가 하나도 없으면 비교할 기준이 없으므로 표시도 검사도 하지 않는다 (enforced = false).
 *
 *   std = { enforced, terms:[{ termId, termNm, engAbbrNm, dmnNm, dataType, dataLen, dataScale, ... }], index: Map<대문자 약어, term> }
 */

const norm = (value) => String(value ?? '').trim().toUpperCase();

export const EMPTY_STD = { enforced: false, terms: [], index: new Map() };

/** GET /erd/standard 응답 → std */
export function buildStd(res) {
    const terms = res?.terms ?? [];
    const index = new Map();
    terms.forEach((term) => { if (!index.has(norm(term.engAbbrNm))) index.set(norm(term.engAbbrNm), term); });
    return { enforced: terms.length > 0, terms, index };
}

// 같은 타입의 다른 이름
const TYPE_ALIAS = {
    INT: 'INTEGER', INT4: 'INTEGER', INT8: 'BIGINT', SERIAL: 'INTEGER', BIGSERIAL: 'BIGINT',
    BOOL: 'BOOLEAN', CHARACTER: 'CHAR', 'CHARACTER VARYING': 'VARCHAR', DECIMAL: 'NUMERIC',
};
// 길이가 의미 없는 타입 : 길이 칸에 값이 남아 있어도 비교하지 않는다 (DDL 에도 붙지 않는다)
const NO_LENGTH = new Set([
    'BIGINT', 'INTEGER', 'SMALLINT', 'TINYINT', 'MEDIUMINT', 'BOOLEAN', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT',
    'DATE', 'UUID', 'JSON', 'JSONB', 'BYTEA', 'BLOB', 'REAL', 'DOUBLE PRECISION', 'DOUBLE', 'YEAR',
]);

// 비교할 수 있는 모양으로 : 타입 별칭을 하나로, 길이의 공백과 ",0" 은 없앤다. 길이가 없는 타입은 길이를 비운다
function normalizeType(type, length) {
    const raw = norm(type).replace(/\(.*$/, '').trim();
    const base = TYPE_ALIAS[raw] ?? raw;
    return { type: base, length: NO_LENGTH.has(base) ? '' : String(length ?? '').replace(/\s+/g, '').replace(/,0$/, '') };
}
const label = ({ type, length }) => `${type}${length ? `(${length})` : ''}`;

/** 용어의 도메인 → ERD 컬럼의 타입 · 길이. 도메인 정보가 없으면 null (컬럼의 타입은 건드리지 않는다) */
export function termTypePatch(term) {
    if (!term?.dataType) return null;
    const paren = /\(([^)]*)\)/.exec(term.dataType)?.[1] ?? '';
    let length = paren;
    if (term.dataLen != null && term.dataLen !== '') {
        length = term.dataScale != null && term.dataScale !== '' ? `${term.dataLen},${term.dataScale}` : String(term.dataLen);
    }
    return normalizeType(term.dataType, length);
}

/** 도메인이 정한 타입을 사람이 읽는 글로 (VARCHAR(100)) */
export function termTypeLabel(term) {
    const patch = termTypePatch(term);
    return patch ? label(patch) : '';
}

/**
 * 컬럼 하나의 표준 상태
 *   NONE     표준을 쓰지 않는 프로젝트이거나 이름이 비어 있음 (표시 없음)
 *   STD      표준에 맞는 컬럼
 *   MISMATCH 이름은 표준이지만 타입 · 길이가 도메인과 다름  → main 에는 저장 · 머지 불가
 *   NONSTD   표준에 없는 컬럼                              → main 에는 저장 · 머지 불가
 *   expected / actual 은 MISMATCH 일 때 표준 타입과 지금 타입
 */
export function columnStatus(col, std) {
    if (!std?.enforced || !norm(col.physicalName)) return { status: 'NONE', term: null };
    const term = std.index.get(norm(col.physicalName));
    if (!term) return { status: 'NONSTD', term: null };

    const want = termTypePatch(term);
    if (want && !col.fk) {
        const have = normalizeType(col.type, col.length);
        if (have.type !== want.type || have.length !== want.length) return { status: 'MISMATCH', term, expected: label(want), actual: label(have) };
    }
    return { status: 'STD', term };
}

/** main 에 넣을 수 없는 상태인가 */
export const isViolation = (status) => status === 'NONSTD' || status === 'MISMATCH';

/** 화면의 표준에 맞지 않는 컬럼 전부 [{ nodeId, tableNm, columnNm, reason:'NAME'|'TYPE', expected, actual }] */
export function collectViolations(nodes, std) {
    if (!std?.enforced) return [];
    const out = [];
    nodes.filter((n) => n.type === 'table').forEach((node) => {
        node.data.columns.forEach((col) => {
            const { status, expected, actual } = columnStatus(col, std);
            if (!isViolation(status)) return;
            out.push({
                nodeId: node.id, tableNm: node.data.physicalName, columnNm: col.physicalName.trim(),
                reason: status === 'MISMATCH' ? 'TYPE' : 'NAME', expected, actual,
            });
        });
    });
    return out;
}

/** 한 건을 설명하는 글 */
export const violationReason = (v) => (v.reason === 'TYPE' ? `타입이 다름 (표준 ${v.expected}, 현재 ${v.actual})` : '표준에 없는 컬럼');

const SHOW_MAX = 10;
export const BLOCK_PREFIX = '표준에 맞지 않는 컬럼이';
/** 서버 메시지와 같은 문구 (action : '저장' | '머지' …) */
export function violationMessage(violations, action) {
    const lines = [
        `${BLOCK_PREFIX} ${violations.length}개 있어 main 에 ${action}할 수 없습니다.`,
        '브랜치에서 표준에 맞게 고치거나 표준사전에 반영한 뒤 다시 시도해 주세요.',
        ...violations.slice(0, SHOW_MAX).map((v) => `- ${v.tableNm}.${v.columnNm} : ${violationReason(v)}`),
    ];
    if (violations.length > SHOW_MAX) lines.push(`… 외 ${violations.length - SHOW_MAX}개`);
    return lines.join('\n');
}

/** 용어 검색 : 용어명(한글) · 영문약어 · 구성 단어에 글자가 들어 있는 것. 이름이 앞에서부터 맞는 것을 먼저 */
export function searchTerms(std, query, limit = 30) {
    const q = String(query ?? '').trim().toLowerCase();
    const terms = std?.terms ?? [];
    if (!q) return terms.slice(0, limit);
    const rank = (term) => {
        const name = String(term.termNm ?? '').toLowerCase();
        const abbr = String(term.engAbbrNm ?? '').toLowerCase();
        if (abbr === q || name === q) return 0;
        if (name.startsWith(q) || abbr.startsWith(q)) return 1;
        if (name.includes(q) || abbr.includes(q)) return 2;
        return String(term.cmpsWordNm ?? '').toLowerCase().includes(q) ? 3 : -1;
    };
    return terms
        .map((term) => ({ term, r: rank(term) }))
        .filter((x) => x.r >= 0)
        .sort((a, b) => a.r - b.r)
        .slice(0, limit)
        .map((x) => x.term);
}
