/**
 * 이관식 (JAS Migration Expression)
 *   TOBE 컬럼에 들어갈 값을 ASIS 컬럼으로 계산하는 작은 식 언어.
 *   DB 종류(PostgreSQL / MySQL)에 관계없이 같은 식을 쓰고, SQL 로 번역해서 INSERT … SELECT 에 넣는다.
 *
 *   예) CONCAT('ID', LPAD(id, 3, '0'))            1 → ID001
 *       CONCAT(last_nm, first_nm)                 컬럼 합치기
 *       SUBSTR(tel, 1, 3)                         컬럼 나누기
 *       MAP(sex, '1', 'M', '2', 'F', 'U')         코드 변환 (마지막 값은 기본값)
 *       IF(use_yn = 'Y', 1, 0)                    조건
 *       DATE(reg_dt, 'YYYYMMDD')                  문자 → 날짜
 *       SEQ()                                     1, 2, 3 … 일련번호
 *       RAW('내가 직접 쓴 SQL')                    식으로 안 되는 부분은 SQL 을 그대로
 *
 *   예) SWITCH
 *         CASE A.pwd = 1 THEN 'TEMP'             분기
 *         CASE A.pwd = 2 THEN 'NORMAL'
 *         DEFAULT 'ETC'
 *       END
 *
 *   문법
 *     값    : 123  1.5  'text'  "text"  NULL  TRUE  FALSE   (문자열 안의 따옴표는 두 번: 'it''s')
 *     컬럼  : 컬럼명  테이블명.컬럼명  [이름에 공백이 있는 컬럼]
 *     이어 붙이기 : + 또는 ||      ( + 는 한쪽이라도 글자면 이어 붙이고, 둘 다 숫자면 더한다 )
 *     연산  : + - * / %  = <> != < > <= >=  AND OR NOT  IS [NOT] NULL  [NOT] IN (…)  [NOT] LIKE  BETWEEN a AND b
 *     분기  : SWITCH  CASE 조건 THEN 값 …  DEFAULT 값  END      (SWITCH 값  CASE 비교값 THEN 값 …  도 된다)
 *             CASE WHEN 조건 THEN 값 … ELSE 값 END
 *     함수  : FUNCTION_DOCS 참고
 */

export class ExprError extends Error {
    constructor(message, pos = 0) {
        super(message);
        this.pos = pos;
    }
}

// ───────── 토큰 ─────────
const ID_CHAR = /[\wㄱ-ㆎ가-힣]/;
const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'IS', 'NULL', 'TRUE', 'FALSE', 'IN', 'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END']);

function tokenize(src) {
    const toks = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) { i += 1; continue; }
        const pos = i;
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
            let j = i;
            while (/[0-9]/.test(src[j] ?? '')) j += 1;
            if (src[j] === '.') { j += 1; while (/[0-9]/.test(src[j] ?? '')) j += 1; }
            toks.push({ t: 'num', v: src.slice(i, j), pos });
            i = j;
            continue;
        }
        if (ch === "'" || ch === '"') {
            let j = i + 1;
            let out = '';
            for (;;) {
                if (j >= src.length) throw new ExprError(`문자열이 닫히지 않았습니다. ${ch} 로 끝내 주세요.`, pos);
                if (src[j] === ch) {
                    if (src[j + 1] === ch) { out += ch; j += 2; continue; }
                    break;
                }
                out += src[j];
                j += 1;
            }
            toks.push({ t: 'str', v: out, pos });
            i = j + 1;
            continue;
        }
        if (ch === '[') {
            const j = src.indexOf(']', i);
            if (j < 0) throw new ExprError("컬럼 이름의 ']' 가 닫히지 않았습니다.", pos);
            toks.push({ t: 'id', v: src.slice(i + 1, j).trim(), pos, bracket: true });
            i = j + 1;
            continue;
        }
        if (ID_CHAR.test(ch)) {
            let j = i;
            while (ID_CHAR.test(src[j] ?? '')) j += 1;
            toks.push({ t: 'id', v: src.slice(i, j), pos });
            i = j;
            continue;
        }
        const two = src.slice(i, i + 2);
        if (['||', '<>', '!=', '<=', '>='].includes(two)) { toks.push({ t: 'op', v: two === '!=' ? '<>' : two, pos }); i += 2; continue; }
        if ('=<>+-*/%(),.'.includes(ch)) { toks.push({ t: 'op', v: ch, pos }); i += 1; continue; }
        throw new ExprError(`사용할 수 없는 문자입니다: ${ch}`, pos);
    }
    return toks;
}

// ───────── 파서 (우선순위: OR < AND < NOT < 비교 < || < + - < * / % < 단항 -) ─────────
function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const isOp = (v) => toks[p]?.t === 'op' && toks[p].v === v;
    const isKw = (v) => toks[p]?.t === 'id' && !toks[p].bracket && toks[p].v.toUpperCase() === v;
    const posOf = () => toks[p]?.pos ?? src.length;
    const eatOp = (v) => { if (isOp(v)) { p += 1; return true; } return false; };
    const eatKw = (v) => { if (isKw(v)) { p += 1; return true; } return false; };
    const needOp = (v) => { if (!eatOp(v)) throw new ExprError(`'${v}' 가 필요합니다.`, posOf()); };
    const needKw = (v) => { if (!eatKw(v)) throw new ExprError(`${v} 가 필요합니다.`, posOf()); };

    function parseOr() {
        let left = parseAnd();
        while (isKw('OR')) { const pos = posOf(); p += 1; left = { k: 'bin', op: 'OR', l: left, r: parseAnd(), pos }; }
        return left;
    }
    function parseAnd() {
        let left = parseNot();
        while (isKw('AND')) { const pos = posOf(); p += 1; left = { k: 'bin', op: 'AND', l: left, r: parseNot(), pos }; }
        return left;
    }
    function parseNot() {
        if (isKw('NOT')) { const pos = posOf(); p += 1; return { k: 'not', x: parseNot(), pos }; }
        return parseCmp();
    }
    function parseCmp() {
        const left = parseConcat();
        const pos = posOf();
        if (isKw('IS')) {
            p += 1;
            const not = eatKw('NOT');
            needKw('NULL');
            return { k: 'isnull', x: left, not, pos };
        }
        const not = isKw('NOT') && ['IN', 'LIKE', 'BETWEEN'].some((w) => toks[p + 1]?.t === 'id' && toks[p + 1].v.toUpperCase() === w);
        if (not) p += 1;
        if (eatKw('IN')) {
            needOp('(');
            const list = [parseOr()];
            while (eatOp(',')) list.push(parseOr());
            needOp(')');
            return { k: 'in', x: left, list, not, pos };
        }
        if (eatKw('LIKE')) return { k: 'like', x: left, pattern: parseConcat(), not, pos };
        if (eatKw('BETWEEN')) {
            const lo = parseConcat();
            needKw('AND');
            return { k: 'between', x: left, lo, hi: parseConcat(), not, pos };
        }
        for (const op of ['=', '<>', '<=', '>=', '<', '>']) {
            if (isOp(op)) { p += 1; return { k: 'bin', op, l: left, r: parseConcat(), pos }; }
        }
        return left;
    }
    function parseConcat() {
        let left = parseAdd();
        while (isOp('||')) {
            const pos = posOf();
            p += 1;
            const right = parseAdd();
            left = { k: 'call', name: 'CONCAT', args: [...(left.k === 'call' && left.name === 'CONCAT' && left.flat ? left.args : [left]), right], flat: true, pos };
        }
        return left;
    }
    function parseAdd() {
        let left = parseMul();
        while (isOp('+') || isOp('-')) { const pos = posOf(); const op = toks[p].v; p += 1; left = { k: 'bin', op, l: left, r: parseMul(), pos }; }
        return left;
    }
    function parseMul() {
        let left = parseUnary();
        while (isOp('*') || isOp('/') || isOp('%')) { const pos = posOf(); const op = toks[p].v; p += 1; left = { k: 'bin', op, l: left, r: parseUnary(), pos }; }
        return left;
    }
    function parseUnary() {
        if (isOp('-')) { const pos = posOf(); p += 1; return { k: 'neg', x: parseUnary(), pos }; }
        if (isOp('+')) { p += 1; return parseUnary(); }
        return parsePrimary();
    }
    function parsePrimary() {
        const tok = peek();
        const pos = posOf();
        if (!tok) throw new ExprError('식이 끝났습니다. 값이 더 필요합니다.', src.length);
        if (tok.t === 'num') { p += 1; return { k: 'num', v: tok.v, pos }; }
        if (tok.t === 'str') { p += 1; return { k: 'str', v: tok.v, pos }; }
        if (tok.t === 'op' && tok.v === '(') {
            p += 1;
            const inner = parseOr();
            needOp(')');
            return { k: 'paren', x: inner, pos };
        }
        if (tok.t !== 'id') throw new ExprError(`여기에는 쓸 수 없습니다: ${tok.v}`, pos);

        if (!tok.bracket) {
            const word = tok.v.toUpperCase();
            if (word === 'NULL') { p += 1; return { k: 'null', pos }; }
            if (word === 'TRUE' || word === 'FALSE') { p += 1; return { k: 'bool', v: word, pos }; }
            if (word === 'CASE') return parseCase();
            if (word === 'SWITCH' && !(toks[p + 1]?.t === 'op' && toks[p + 1].v === '.')) return parseSwitch();
            if (KEYWORDS.has(word)) throw new ExprError(`${word} 는 여기에 쓸 수 없습니다.`, pos);
            if (toks[p + 1]?.t === 'op' && toks[p + 1].v === '(') {
                p += 2;
                const args = [];
                if (!isOp(')')) {
                    args.push(parseOr());
                    while (eatOp(',')) args.push(parseOr());
                }
                needOp(')');
                return { k: 'call', name: word, args, pos };
            }
        }
        // 컬럼 : 이름 / 테이블.이름 / [테이블.이름]
        p += 1;
        if (tok.bracket) {
            const dot = tok.v.lastIndexOf('.');
            return dot > 0 ? { k: 'col', q: tok.v.slice(0, dot).trim(), name: tok.v.slice(dot + 1).trim(), pos } : { k: 'col', q: null, name: tok.v, pos };
        }
        if (isOp('.') && toks[p + 1]?.t === 'id') {
            p += 1;
            const name = toks[p].v;
            p += 1;
            return { k: 'col', q: tok.v, name, pos };
        }
        return { k: 'col', q: null, name: tok.v, pos };
    }
    function parseCase() {
        const pos = posOf();
        p += 1;
        const operand = isKw('WHEN') ? null : parseOr();
        const whens = [];
        while (eatKw('WHEN')) {
            const cond = parseOr();
            needKw('THEN');
            whens.push({ cond, then: parseOr() });
        }
        if (whens.length === 0) throw new ExprError('CASE 에는 WHEN … THEN … 이 하나 이상 필요합니다.', pos);
        const otherwise = eatKw('ELSE') ? parseOr() : null;
        needKw('END');
        return { k: 'case', operand, whens, otherwise, pos };
    }

    // SWITCH [값]  CASE 조건|비교값 THEN 값 …  [DEFAULT 값]  [END]  → CASE 식과 같은 구조
    function parseSwitch() {
        const pos = posOf();
        p += 1;
        const operand = isKw('CASE') ? null : parseOr();
        const whens = [];
        while (eatKw('CASE')) {
            const cond = parseOr();
            needKw('THEN');
            whens.push({ cond, then: parseOr() });
        }
        if (whens.length === 0) throw new ExprError('SWITCH 에는 CASE 조건 THEN 값 이 하나 이상 필요합니다.', pos);
        let otherwise = null;
        if (isKw('DEFAULT')) {
            p += 1;
            eatKw('THEN');
            otherwise = parseOr();
        }
        if (!eatKw('END') && p < toks.length) throw new ExprError('SWITCH 는 CASE 조건 THEN 값 …, DEFAULT 값, END 순서로 씁니다.', posOf());
        return { k: 'case', operand, whens, otherwise, pos };
    }

    if (toks.length === 0) throw new ExprError('식이 비어 있습니다.', 0);
    const ast = parseOr();
    if (p < toks.length) throw new ExprError(`식이 여기서 끝나야 합니다: ${toks[p].v}`, toks[p].pos);
    return ast;
}

// ───────── 타입 계열 ─────────
export function familyOf(dataType) {
    const t = String(dataType ?? '').toUpperCase();
    if (/CHAR|TEXT|CLOB|STRING|UUID|JSON/.test(t)) return 'text';
    if (/INT|NUMERIC|DECIMAL|NUMBER|FLOAT|DOUBLE|REAL|SERIAL|MONEY/.test(t)) return 'number';
    if (/DATE|TIME/.test(t)) return 'date';
    if (/BOOL|BIT/.test(t)) return 'bool';
    return 'unknown';
}

// ───────── SQL 번역 ─────────
const sqlText = (value, mysql) => `'${String(value).replace(/'/g, "''").replace(mysql ? /\\/g : /(?!)/g, '\\\\')}'`;

// 날짜 서식 : YYYY MM DD HH24 MI SS → MySQL 서식
function mysqlFormat(fmt) {
    const map = { YYYY: '%Y', YY: '%y', MM: '%m', DD: '%d', HH24: '%H', HH12: '%h', HH: '%h', MI: '%i', SS: '%s' };
    return fmt.replace(/YYYY|YY|MM|DD|HH24|HH12|HH|MI|SS/g, (m) => map[m]);
}

const UNITS = ['YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND'];

/** 함수 목록 : name, 인자 개수, 설명 (화면 도움말에도 쓴다) */
export const FUNCTION_DOCS = [
    { group: '문자', name: 'CONCAT', sig: 'CONCAT(a, b, …)', desc: '이어 붙입니다. NULL 은 빈 글자로 봅니다. a + b 나 a || b 도 같은 뜻', example: "CONCAT('ID', id)" },
    { group: '문자', name: 'LPAD', sig: 'LPAD(값, 길이, 채울글자)', desc: '왼쪽을 채워 길이를 맞춥니다 (숫자도 됩니다)', example: "LPAD(id, 3, '0')   → 001" },
    { group: '문자', name: 'RPAD', sig: 'RPAD(값, 길이, 채울글자)', desc: '오른쪽을 채웁니다', example: "RPAD(cd, 5, '_')" },
    { group: '문자', name: 'SUBSTR', sig: 'SUBSTR(값, 시작, 길이)', desc: '일부만 자릅니다. 시작은 1 부터, 길이는 생략 가능', example: 'SUBSTR(tel, 1, 3)' },
    { group: '문자', name: 'LEFT', sig: 'LEFT(값, n)', desc: '앞에서 n 글자', example: 'LEFT(zip, 3)' },
    { group: '문자', name: 'RIGHT', sig: 'RIGHT(값, n)', desc: '뒤에서 n 글자', example: 'RIGHT(zip, 2)' },
    { group: '문자', name: 'UPPER', sig: 'UPPER(값)', desc: '대문자', example: 'UPPER(code)' },
    { group: '문자', name: 'LOWER', sig: 'LOWER(값)', desc: '소문자', example: 'LOWER(email)' },
    { group: '문자', name: 'TRIM', sig: 'TRIM(값)', desc: '앞뒤 공백 제거 (LTRIM · RTRIM 도 있습니다)', example: 'TRIM(name)' },
    { group: '문자', name: 'REPLACE', sig: 'REPLACE(값, 찾을것, 바꿀것)', desc: '글자 바꾸기', example: "REPLACE(tel, '-', '')" },
    { group: '문자', name: 'LENGTH', sig: 'LENGTH(값)', desc: '글자 수', example: 'LENGTH(name)' },
    { group: '문자', name: 'POS', sig: 'POS(값, 찾을것)', desc: '찾은 위치 (1 부터, 없으면 0)', example: "POS(email, '@')" },
    { group: '변환', name: 'TEXT', sig: 'TEXT(값)', desc: '문자로', example: 'TEXT(id)' },
    { group: '변환', name: 'NUM', sig: 'NUM(값)', desc: '숫자(소수 가능)로', example: 'NUM(price_txt)' },
    { group: '변환', name: 'INT', sig: 'INT(값)', desc: '정수로', example: 'INT(qty_txt)' },
    { group: '변환', name: 'DATE', sig: "DATE(값, '서식')", desc: "문자 → 날짜. 서식 YYYY MM DD HH24 MI SS, 서식을 빼면 그대로 변환", example: "DATE(reg_dt, 'YYYYMMDD')" },
    { group: '변환', name: 'FORMAT', sig: "FORMAT(날짜, '서식')", desc: '날짜 → 문자', example: "FORMAT(reg_dt, 'YYYY-MM-DD')" },
    { group: '값 선택', name: 'IF', sig: 'IF(조건, 참일때, 거짓일때)', desc: '조건에 따라 값을 고릅니다', example: "IF(use_yn = 'Y', 1, 0)" },
    { group: '값 선택', name: 'MAP', sig: 'MAP(값, 옛값1, 새값1, 옛값2, 새값2, …, 나머지)', desc: '코드 변환표. 마지막에 홀로 둔 값이 나머지의 값 (없으면 NULL)', example: "MAP(sex, '1', 'M', '2', 'F', 'U')" },
    { group: '값 선택', name: 'COALESCE', sig: 'COALESCE(a, b, …)', desc: '처음으로 NULL 이 아닌 값 (NVL 도 같습니다)', example: "COALESCE(nick, name, '무명')" },
    { group: '값 선택', name: 'NULLIF', sig: 'NULLIF(a, b)', desc: 'a 와 b 가 같으면 NULL', example: "NULLIF(memo, '')" },
    { group: '값 선택', name: 'GREATEST', sig: 'GREATEST(a, b, …)', desc: '가장 큰 값 (LEAST 는 가장 작은 값)', example: 'GREATEST(a, b)' },
    { group: '숫자', name: 'ROUND', sig: 'ROUND(값, 자리)', desc: '반올림. 자리는 생략 가능 (ABS · FLOOR · CEIL 도 있습니다)', example: 'ROUND(price, 2)' },
    { group: '날짜', name: 'NOW', sig: 'NOW()', desc: '이관 시점의 일시 (TODAY() 는 날짜)', example: 'NOW()' },
    { group: '날짜', name: 'DATEADD', sig: "DATEADD(날짜, 수, 'DAY')", desc: 'YEAR · MONTH · DAY · HOUR · MINUTE · SECOND 만큼 더합니다', example: "DATEADD(reg_dt, 30, 'DAY')" },
    { group: '집계', name: 'SUM', sig: 'SUM(값)', desc: '합계. 집계 함수는 원본의 "그룹(GROUP BY)" 과 함께 씁니다 (AVG · MIN · MAX 도 있습니다)', example: 'SUM(amount)' },
    { group: '집계', name: 'COUNT', sig: 'COUNT(값)', desc: '건수. 값을 빼면 행 수 (COUNT_DISTINCT(값) 은 중복을 뺀 건수)', example: 'COUNT()' },
    { group: '집계', name: 'MIN', sig: 'MIN(값)', desc: '가장 작은 값 (MAX 는 가장 큰 값)', example: 'MIN(reg_dt)' },
    { group: '집계', name: 'JOIN_TEXT', sig: "JOIN_TEXT(값, 구분자)", desc: '그룹의 값을 구분자로 이어 붙입니다. 구분자 생략 시 쉼표', example: "JOIN_TEXT(tag_nm, ' / ')" },
    { group: '기타', name: 'SEQ', sig: 'SEQ(시작값)', desc: '1, 2, 3 … 일련번호. 시작값은 생략 가능, 원본 PK 순서로 매깁니다', example: 'SEQ(1000)' },
    { group: '기타', name: 'UUID', sig: 'UUID()', desc: '새 UUID', example: 'UUID()' },
    { group: '기타', name: 'RAW', sig: "RAW('SQL')", desc: '식으로 안 되는 부분을 SQL 그대로 넣습니다. DB 종류에 맞게 직접 책임지세요', example: "RAW('now() - interval ''1 day''')" },
];

const FN = {
    CONCAT: { min: 1, max: 99, gen: (a, c) => ({ sql: c.pg ? `CONCAT(${a.map((x) => x.sql).join(', ')})` : `CONCAT_WS('', ${a.map((x) => x.sql).join(', ')})`, type: 'text' }) },
    LPAD: { min: 2, max: 3, gen: (a, c) => ({ sql: `LPAD(${c.T(a[0])}, ${a[1].sql}, ${a[2]?.sql ?? "' '"})`, type: 'text' }) },
    RPAD: { min: 2, max: 3, gen: (a, c) => ({ sql: `RPAD(${c.T(a[0])}, ${a[1].sql}, ${a[2]?.sql ?? "' '"})`, type: 'text' }) },
    SUBSTR: { min: 2, max: 3, gen: (a, c) => ({ sql: `SUBSTR(${c.T(a[0])}, ${a.slice(1).map((x) => x.sql).join(', ')})`, type: 'text' }) },
    LEFT: { min: 2, max: 2, gen: (a, c) => ({ sql: `LEFT(${c.T(a[0])}, ${a[1].sql})`, type: 'text' }) },
    RIGHT: { min: 2, max: 2, gen: (a, c) => ({ sql: `RIGHT(${c.T(a[0])}, ${a[1].sql})`, type: 'text' }) },
    UPPER: { min: 1, max: 1, gen: (a, c) => ({ sql: `UPPER(${c.T(a[0])})`, type: 'text' }) },
    LOWER: { min: 1, max: 1, gen: (a, c) => ({ sql: `LOWER(${c.T(a[0])})`, type: 'text' }) },
    TRIM: { min: 1, max: 1, gen: (a, c) => ({ sql: `TRIM(${c.T(a[0])})`, type: 'text' }) },
    LTRIM: { min: 1, max: 1, gen: (a, c) => ({ sql: `LTRIM(${c.T(a[0])})`, type: 'text' }) },
    RTRIM: { min: 1, max: 1, gen: (a, c) => ({ sql: `RTRIM(${c.T(a[0])})`, type: 'text' }) },
    REPLACE: { min: 3, max: 3, gen: (a, c) => ({ sql: `REPLACE(${c.T(a[0])}, ${a[1].sql}, ${a[2].sql})`, type: 'text' }) },
    LENGTH: { min: 1, max: 1, gen: (a, c) => ({ sql: `CHAR_LENGTH(${c.T(a[0])})`, type: 'number' }) },
    POS: { min: 2, max: 2, gen: (a, c) => ({ sql: c.pg ? `STRPOS(${c.T(a[0])}, ${a[1].sql})` : `INSTR(${a[0].sql}, ${a[1].sql})`, type: 'number' }) },
    TEXT: { min: 1, max: 1, gen: (a, c) => ({ sql: `CAST(${a[0].sql} AS ${c.pg ? 'TEXT' : 'CHAR'})`, type: 'text' }) },
    NUM: { min: 1, max: 1, gen: (a, c) => ({ sql: `CAST(${a[0].sql} AS ${c.pg ? 'NUMERIC' : 'DECIMAL(38,10)'})`, type: 'number' }) },
    INT: { min: 1, max: 1, gen: (a, c) => ({ sql: `CAST(${a[0].sql} AS ${c.pg ? 'BIGINT' : 'SIGNED'})`, type: 'number' }) },
    DATE: {
        min: 1, max: 2,
        gen: (a, c, nodes) => {
            if (a.length === 1) return { sql: `CAST(${a[0].sql} AS DATE)`, type: 'date' };
            if (nodes[1].k !== 'str') throw new ExprError("DATE 의 서식은 'YYYYMMDD' 처럼 글자로 직접 써야 합니다.", nodes[1].pos);
            return { sql: c.pg ? `TO_DATE(${c.T(a[0])}, ${a[1].sql})` : `STR_TO_DATE(${a[0].sql}, ${sqlText(mysqlFormat(nodes[1].v), true)})`, type: 'date' };
        },
    },
    FORMAT: {
        min: 2, max: 2,
        gen: (a, c, nodes) => {
            if (nodes[1].k !== 'str') throw new ExprError("FORMAT 의 서식은 'YYYY-MM-DD' 처럼 글자로 직접 써야 합니다.", nodes[1].pos);
            return { sql: c.pg ? `TO_CHAR(${a[0].sql}, ${a[1].sql})` : `DATE_FORMAT(${a[0].sql}, ${sqlText(mysqlFormat(nodes[1].v), true)})`, type: 'text' };
        },
    },
    COALESCE: { min: 1, max: 99, gen: (a) => ({ sql: `COALESCE(${a.map((x) => x.sql).join(', ')})`, type: a.find((x) => x.type !== 'unknown')?.type ?? 'unknown' }) },
    NULLIF: { min: 2, max: 2, gen: (a) => ({ sql: `NULLIF(${a[0].sql}, ${a[1].sql})`, type: a[0].type }) },
    GREATEST: { min: 2, max: 99, gen: (a) => ({ sql: `GREATEST(${a.map((x) => x.sql).join(', ')})`, type: a[0].type }) },
    LEAST: { min: 2, max: 99, gen: (a) => ({ sql: `LEAST(${a.map((x) => x.sql).join(', ')})`, type: a[0].type }) },
    IF: { min: 3, max: 3, gen: (a) => ({ sql: `CASE WHEN ${a[0].sql} THEN ${a[1].sql} ELSE ${a[2].sql} END`, type: a[1].type !== 'unknown' ? a[1].type : a[2].type }) },
    MAP: {
        min: 3, max: 99,
        gen: (a) => {
            const rest = a.slice(1);
            const hasElse = rest.length % 2 === 1;
            const pairs = hasElse ? rest.slice(0, -1) : rest;
            const whens = [];
            for (let i = 0; i < pairs.length; i += 2) whens.push(`WHEN ${pairs[i].sql} THEN ${pairs[i + 1].sql}`);
            const type = [...pairs.filter((_, i) => i % 2 === 1), ...(hasElse ? [rest[rest.length - 1]] : [])].find((x) => x.type !== 'unknown')?.type ?? 'unknown';
            return { sql: `CASE ${a[0].sql} ${whens.join(' ')}${hasElse ? ` ELSE ${rest[rest.length - 1].sql}` : ''} END`, type };
        },
    },
    ABS: { min: 1, max: 1, gen: (a) => ({ sql: `ABS(${a[0].sql})`, type: 'number' }) },
    FLOOR: { min: 1, max: 1, gen: (a) => ({ sql: `FLOOR(${a[0].sql})`, type: 'number' }) },
    CEIL: { min: 1, max: 1, gen: (a) => ({ sql: `CEIL(${a[0].sql})`, type: 'number' }) },
    ROUND: { min: 1, max: 2, gen: (a, c) => ({ sql: c.pg ? `ROUND(CAST(${a[0].sql} AS NUMERIC)${a[1] ? `, ${a[1].sql}` : ''})` : `ROUND(${a.map((x) => x.sql).join(', ')})`, type: 'number' }) },
    NOW: { min: 0, max: 0, gen: () => ({ sql: 'CURRENT_TIMESTAMP', type: 'date' }) },
    TODAY: { min: 0, max: 0, gen: () => ({ sql: 'CURRENT_DATE', type: 'date' }) },
    UUID: { min: 0, max: 0, gen: (a, c) => ({ sql: c.pg ? 'GEN_RANDOM_UUID()' : 'UUID()', type: 'text' }) },
    SEQ: {
        min: 0, max: 1,
        gen: (a, c) => {
            const over = `ROW_NUMBER() OVER (${c.orderBy ? `ORDER BY ${c.orderBy}` : ''})`;
            return { sql: a[0] ? `(${over} + (${a[0].sql} - 1))` : over, type: 'number' };
        },
    },
    DATEADD: {
        min: 3, max: 3,
        gen: (a, c, nodes) => {
            const unit = nodes[2].k === 'str' ? nodes[2].v.toUpperCase() : '';
            if (!UNITS.includes(unit)) throw new ExprError(`DATEADD 의 단위는 ${UNITS.join(' · ')} 중 하나를 글자로 써야 합니다.`, nodes[2].pos);
            return { sql: c.pg ? `(${a[0].sql} + ${a[1].sql} * INTERVAL '1 ${unit}')` : `DATE_ADD(${a[0].sql}, INTERVAL ${a[1].sql} ${unit})`, type: 'date' };
        },
    },
    RAW: {
        min: 1, max: 1,
        gen: (a, c, nodes) => {
            if (nodes[0].k !== 'str') throw new ExprError("RAW 에는 SQL 을 글자로 써야 합니다. 예) RAW('now()')", nodes[0].pos);
            c.state.raw = true;
            return { sql: `(${nodes[0].v})`, type: 'unknown' };
        },
    },
};
// 집계 함수 : 원본의 GROUP BY 와 함께 쓴다
FN.SUM = { min: 1, max: 1, agg: true, gen: (a) => ({ sql: `SUM(${a[0].sql})`, type: 'number' }) };
FN.AVG = { min: 1, max: 1, agg: true, gen: (a) => ({ sql: `AVG(${a[0].sql})`, type: 'number' }) };
FN.MIN = { min: 1, max: 1, agg: true, gen: (a) => ({ sql: `MIN(${a[0].sql})`, type: a[0].type }) };
FN.MAX = { min: 1, max: 1, agg: true, gen: (a) => ({ sql: `MAX(${a[0].sql})`, type: a[0].type }) };
FN.COUNT = { min: 0, max: 1, agg: true, gen: (a) => ({ sql: a[0] ? `COUNT(${a[0].sql})` : 'COUNT(*)', type: 'number' }) };
FN.COUNT_DISTINCT = { min: 1, max: 1, agg: true, gen: (a) => ({ sql: `COUNT(DISTINCT ${a[0].sql})`, type: 'number' }) };
FN.JOIN_TEXT = {
    min: 1, max: 2, agg: true,
    gen: (a, c) => {
        const sep = a[1]?.sql ?? "','";
        return { sql: c.pg ? `STRING_AGG(${c.T(a[0])}, ${sep})` : `GROUP_CONCAT(${a[0].sql} SEPARATOR ${sep})`, type: 'text' };
    },
};
FN.NVL = FN.COALESCE;

// 글자 값과 숫자 상수를 비교하면 상수를 글자로 바꾼다 (PostgreSQL 은 '1' = 1 같은 비교를 거부한다)
const matchText = (value, node, other) => (other.type === 'text' && node.k === 'num' ? { sql: `'${node.v}'`, type: 'text' } : value);

function compile(node, c) {
    const rec = (n) => compile(n, c);
    switch (node.k) {
        case 'num': return { sql: node.v, type: 'number' };
        case 'str': return { sql: sqlText(node.v, !c.pg), type: 'text' };
        case 'bool': return { sql: node.v, type: 'bool' };
        case 'null': return { sql: 'NULL', type: 'unknown' };
        case 'paren': { const r = rec(node.x); return { sql: `(${r.sql})`, type: r.type }; }
        case 'neg': { const r = rec(node.x); return { sql: `(-${r.sql})`, type: 'number' }; }
        case 'not': return { sql: `(NOT ${rec(node.x).sql})`, type: 'bool' };
        case 'col': {
            const r = c.col(node.q, node.name, node.pos);
            c.state.refs.push({ q: node.q, name: node.name, inAgg: c.aggDepth > 0 });
            return r;
        }
        case 'isnull': return { sql: `(${rec(node.x).sql} IS ${node.not ? 'NOT ' : ''}NULL)`, type: 'bool' };
        case 'in': return { sql: `(${rec(node.x).sql} ${node.not ? 'NOT ' : ''}IN (${node.list.map((n) => rec(n).sql).join(', ')}))`, type: 'bool' };
        case 'like': return { sql: `(${c.T(rec(node.x))} ${node.not ? 'NOT ' : ''}LIKE ${rec(node.pattern).sql})`, type: 'bool' };
        case 'between': return { sql: `(${rec(node.x).sql} ${node.not ? 'NOT ' : ''}BETWEEN ${rec(node.lo).sql} AND ${rec(node.hi).sql})`, type: 'bool' };
        case 'bin': {
            const l = rec(node.l);
            const r = rec(node.r);
            if (['AND', 'OR'].includes(node.op)) return { sql: `(${l.sql} ${node.op} ${r.sql})`, type: 'bool' };
            if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) return { sql: `(${matchText(l, node.l, r).sql} ${node.op} ${matchText(r, node.r, l).sql})`, type: 'bool' };
            // + 는 한쪽이라도 글자면 이어 붙인다. 'a' + b + c 처럼 이어지는 것은 CONCAT 하나로 모은다
            if (node.op === '+' && (l.type === 'text' || r.type === 'text')) {
                const parts = [...(l.parts ?? [l.sql]), ...(r.parts ?? [r.sql])];
                return { sql: c.pg ? `CONCAT(${parts.join(', ')})` : `CONCAT_WS('', ${parts.join(', ')})`, type: 'text', parts };
            }
            if (node.op === '/') return { sql: c.pg ? `(CAST(${l.sql} AS NUMERIC) / ${r.sql})` : `(${l.sql} / ${r.sql})`, type: 'number' };
            return { sql: `(${l.sql} ${node.op} ${r.sql})`, type: 'number' };
        }
        case 'case': {
            const parts = [];
            let type = 'unknown';
            const pick = (r) => { if (type === 'unknown') type = r.type; };
            const operand = node.operand ? rec(node.operand) : null;
            node.whens.forEach((w) => {
                const cond = rec(w.cond);
                const then = rec(w.then);
                pick(then);
                parts.push(`WHEN ${operand ? matchText(cond, w.cond, operand).sql : cond.sql} THEN ${then.sql}`);
            });
            const other = node.otherwise ? rec(node.otherwise) : null;
            if (other) pick(other);
            return { sql: `CASE ${operand ? `${operand.sql} ` : ''}${parts.join(' ')}${other ? ` ELSE ${other.sql}` : ''} END`, type };
        }
        case 'call': {
            const spec = FN[node.name];
            if (!spec) {
                const near = Object.keys(FN).filter((n) => n[0] === node.name[0]).slice(0, 5).join(', ');
                throw new ExprError(`알 수 없는 함수입니다: ${node.name}${near ? `  (비슷한 함수: ${near})` : ''}`, node.pos);
            }
            if (node.args.length < spec.min || node.args.length > spec.max) {
                const want = spec.min === spec.max ? `${spec.min}개` : `${spec.min}~${spec.max === 99 ? '여러' : spec.max}개`;
                throw new ExprError(`${node.name} 에는 값이 ${want} 필요합니다. (지금 ${node.args.length}개)`, node.pos);
            }
            if (spec.agg) { c.aggDepth += 1; c.state.agg = true; }
            const args = node.args.map(rec);
            if (spec.agg) c.aggDepth -= 1;
            return spec.gen(args, c, node.args);
        }
        default: throw new ExprError('알 수 없는 식입니다.', node.pos ?? 0);
    }
}

/**
 * 식을 SQL 로 번역한다
 *   ctx : { dialect, col(q, name, pos) → { sql, type }, orderBy }   col 은 찾지 못하면 ExprError 를 던진다
 *   → { ok:true, sql, type, raw, refs }  |  { ok:false, error, pos }
 */
export function compileExpr(text, ctx) {
    const pg = ctx.dialect !== 'MYSQL';
    const state = { raw: false, agg: false, refs: [] };
    const c = {
        ...ctx, pg, state, aggDepth: 0, orderBy: ctx.orderBy ?? '',
        T: (r) => (pg && r.type !== 'text' ? `CAST(${r.sql} AS TEXT)` : r.sql),
    };
    try {
        const ast = parse(String(text ?? ''));
        const r = compile(ast, c);
        return { ok: true, sql: r.sql, type: r.type, raw: state.raw, agg: state.agg, refs: state.refs };
    } catch (e) {
        if (e instanceof ExprError) return { ok: false, error: e.message, pos: e.pos };
        throw e;
    }
}

/** "a, CONCAT(b, ','), c" 처럼 괄호 · 따옴표 밖의 쉼표로만 나눈다 (GROUP BY / 정렬 목록용) */
export function splitTopLevel(text) {
    const out = [];
    let depth = 0;
    let quote = '';
    let cur = '';
    const src = String(text ?? '');
    for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        if (quote) {
            cur += ch;
            if (ch === quote) quote = '';
            continue;
        }
        if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
        if (ch === '[') { quote = ']'; cur += ch; continue; }
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
        cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out.filter(Boolean);
}
