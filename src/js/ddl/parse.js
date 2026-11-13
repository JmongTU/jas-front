/**
 * DDL 문자열 → 테이블 / 컬럼 / 관계 (PostgreSQL · MySQL · Oracle 등에서 흔히 쓰는 문법)
 *
 * 읽는 구문
 *   CREATE TABLE        컬럼(타입 · 길이 · NOT NULL · DEFAULT · PRIMARY KEY · UNIQUE · AUTO_INCREMENT / IDENTITY / SERIAL ·
 *                       COMMENT · REFERENCES) + 테이블 제약(PRIMARY KEY · FOREIGN KEY · UNIQUE) + 테이블 COMMENT
 *   ALTER TABLE … ADD   PRIMARY KEY · FOREIGN KEY · UNIQUE (덤프 파일처럼 제약을 뒤에 따로 두는 경우)
 *   COMMENT ON TABLE / COLUMN
 *   CREATE UNIQUE INDEX (컬럼 하나짜리만 UNIQUE 로 반영)
 * 그 밖의 구문(DROP · INSERT · 일반 인덱스 · 시퀀스 등)은 읽지 않고 건너뛴다. 건너뛴 것은 warnings 에 알려 준다.
 *
 * 결과 : { tables:[{ name, comment, columns:[{ name, type, len, nn, pk, uq, ai, def, comment }] }],
 *          relations:[{ name, childTable, childCols, parentTable, parentCols }], warnings:[문자열], statements : 읽은 구문 수 }
 */

// ───────── 토큰 ─────────
//   type : word(따옴표 없는 이름 / 키워드) · id(따옴표로 묶은 이름) · str(문자열) · num · sym(기호 한 글자)
function tokenize(src) {
    const tokens = [];
    const n = src.length;
    let i = 0;

    const push = (type, value, s, e) => tokens.push({ type, value, up: type === 'word' ? value.toUpperCase() : value, s, e });

    while (i < n) {
        const c = src[i];

        if (/\s/.test(c)) {
            i += 1;
        } else if (c === '-' && src[i + 1] === '-') {
            while (i < n && src[i] !== '\n') i += 1;
        } else if (c === '#') {                        // MySQL 한 줄 주석
            while (i < n && src[i] !== '\n') i += 1;
        } else if (c === '/' && src[i + 1] === '*') {
            const end = src.indexOf('*/', i + 2);
            i = end < 0 ? n : end + 2;
        } else if (c === "'") {
            const start = i;
            let value = '';
            i += 1;
            while (i < n) {
                if (src[i] === '\\' && i + 1 < n) {
                    value += src[i + 1];
                    i += 2;
                } else if (src[i] === "'" && src[i + 1] === "'") {
                    value += "'";
                    i += 2;
                } else if (src[i] === "'") {
                    i += 1;
                    break;
                } else {
                    value += src[i];
                    i += 1;
                }
            }
            push('str', value, start, i);
        } else if (c === '"' || c === '`') {
            const start = i;
            let value = '';
            i += 1;
            while (i < n) {
                if (src[i] === c && src[i + 1] === c) {
                    value += c;
                    i += 2;
                } else if (src[i] === c) {
                    i += 1;
                    break;
                } else {
                    value += src[i];
                    i += 1;
                }
            }
            push('id', value, start, i);
        } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
            const start = i;
            while (i < n && /[0-9.]/.test(src[i])) i += 1;
            if ((src[i] === 'e' || src[i] === 'E') && /[0-9+-]/.test(src[i + 1] ?? '')) {
                i += 2;
                while (i < n && /[0-9]/.test(src[i])) i += 1;
            }
            push('num', src.slice(start, i), start, i);
        } else if (/[\p{L}_]/u.test(c)) {
            const start = i;
            while (i < n && /[\p{L}\p{N}_$#@]/u.test(src[i])) i += 1;
            push('word', src.slice(start, i), start, i);
        } else {
            push('sym', c, i, i + 1);
            i += 1;
        }
    }
    return tokens;
}

const isSym = (t, ch) => !!t && t.type === 'sym' && t.value === ch;
const isWord = (t, ...words) => !!t && t.type === 'word' && words.includes(t.up);
const isName = (t) => !!t && (t.type === 'word' || t.type === 'id');

// 여는 괄호(index) 에 맞는 닫는 괄호의 위치
function matchParen(tokens, open) {
    let depth = 0;
    for (let i = open; i < tokens.length; i += 1) {
        if (isSym(tokens[i], '(')) depth += 1;
        else if (isSym(tokens[i], ')')) {
            depth -= 1;
            if (depth === 0) return i;
        }
    }
    return tokens.length - 1;
}

// 괄호 바깥(깊이 0)의 쉼표로 나눈다
function splitTop(tokens) {
    const parts = [];
    let current = [];
    let depth = 0;
    tokens.forEach((t) => {
        if (isSym(t, '(')) depth += 1;
        if (isSym(t, ')')) depth -= 1;
        if (depth === 0 && isSym(t, ',')) {
            parts.push(current);
            current = [];
        } else {
            current.push(t);
        }
    });
    if (current.length > 0) parts.push(current);
    return parts;
}

// 이름 (schema.table.column 처럼 점으로 이어진 것) 읽기 → { parts:[...], next }
function readName(tokens, i) {
    const parts = [];
    let j = i;
    while (isName(tokens[j])) {
        parts.push(tokens[j].value);
        j += 1;
        if (isSym(tokens[j], '.') && isName(tokens[j + 1])) j += 1;
        else break;
    }
    return { parts, next: j };
}

// ( a, b DESC, c(10) ) → ['a', 'b', 'c']
function identList(tokens, open) {
    const close = matchParen(tokens, open);
    const names = splitTop(tokens.slice(open + 1, close)).map((part) => part[0]).filter(isName).map((t) => t.value);
    return { names, next: close + 1 };
}

// 원문에서 토큰 구간을 그대로 잘라 낸다
const rawOf = (src, tokens) => (tokens.length === 0 ? '' : src.slice(tokens[0].s, tokens[tokens.length - 1].e));

// ───────── 컬럼 정의 ─────────
const TYPE_STOP = new Set([
    'NOT', 'NULL', 'DEFAULT', 'PRIMARY', 'UNIQUE', 'REFERENCES', 'CHECK', 'CONSTRAINT', 'AUTO_INCREMENT', 'AUTOINCREMENT',
    'IDENTITY', 'GENERATED', 'COMMENT', 'COLLATE', 'CHARSET', 'ON', 'AS', 'ENCODE', 'KEY',
]);
const DEFAULT_STOP = new Set([
    'NOT', 'NULL', 'PRIMARY', 'UNIQUE', 'REFERENCES', 'CHECK', 'CONSTRAINT', 'AUTO_INCREMENT', 'AUTOINCREMENT', 'COMMENT',
    'COLLATE', 'GENERATED', 'ON',
]);

const TYPE_ALIAS = {
    'CHARACTER VARYING': 'VARCHAR',
    CHARACTER: 'CHAR',
    'TIMESTAMP WITHOUT TIME ZONE': 'TIMESTAMP',
    'TIMESTAMP WITH TIME ZONE': 'TIMESTAMPTZ',
    'TIME WITHOUT TIME ZONE': 'TIME',
    'TIME WITH TIME ZONE': 'TIMETZ',
    INT4: 'INTEGER', INT8: 'BIGINT', INT2: 'SMALLINT', BOOL: 'BOOLEAN',
};
const SERIAL_TYPE = { SERIAL: 'INTEGER', BIGSERIAL: 'BIGINT', SMALLSERIAL: 'SMALLINT', SERIAL4: 'INTEGER', SERIAL8: 'BIGINT' };

// 타입 읽기 : 단어들 + (길이) → { type, len, next, ai }
function readType(src, d, start) {
    const words = [];
    let len = '';
    let j = start;

    while (j < d.length) {
        const t = d[j];
        if (t.type === 'word' && !(TYPE_STOP.has(t.up) || (t.up === 'CHARACTER' && words.length > 0))) {
            words.push(t.up);
            j += 1;
        } else if (isSym(t, '(') && !len) {
            const close = matchParen(d, j);
            const inner = d.slice(j + 1, close);
            len = words[0] === 'ENUM' || words[0] === 'SET' ? rawOf(src, inner) : inner.map((x) => x.value).join('').replace(/\s+/g, '');
            j = close + 1;
        } else if (isSym(t, '[')) {                   // PostgreSQL 배열 타입 (int[])
            words.push('[]');
            j += isSym(d[j + 1], ']') ? 2 : 1;
        } else {
            break;
        }
    }

    let type = words.filter((w) => w !== '[]').join(' ');
    const array = words.includes('[]') ? '[]' : '';
    let ai = false;
    if (SERIAL_TYPE[type]) {
        ai = true;
        type = SERIAL_TYPE[type];
    }
    type = (TYPE_ALIAS[type] ?? type) + array;
    return { type, len, next: j, ai };
}

// 컬럼 한 줄 : 이름 타입 옵션… → { column, relation|null }
function parseColumn(src, d, tableName) {
    const column = { name: d[0].value, type: '', len: '', nn: false, pk: false, uq: false, ai: false, def: '', comment: '' };
    let relation = null;

    const typeInfo = readType(src, d, 1);
    column.type = typeInfo.type;
    column.len = typeInfo.len;
    column.ai = typeInfo.ai;

    let i = typeInfo.next;
    while (i < d.length) {
        const t = d[i];
        const next = d[i + 1];

        if (isWord(t, 'NOT') && isWord(next, 'NULL')) {
            column.nn = true;
            i += 2;
        } else if (isWord(t, 'NULL')) {
            i += 1;
        } else if (isWord(t, 'DEFAULT')) {
            i += 1;
            const from = i;
            let depth = 0;
            while (i < d.length) {
                if (isSym(d[i], '(')) depth += 1;
                if (isSym(d[i], ')')) depth -= 1;
                if (depth === 0 && i > from && d[i].type === 'word' && DEFAULT_STOP.has(d[i].up)) break;
                i += 1;
            }
            const expr = d.slice(from, i);
            const raw = rawOf(src, expr);
            if (/^nextval\(/i.test(raw)) column.ai = true;                  // PostgreSQL SERIAL 이 만든 기본값
            else if (!/^null$/i.test(raw)) column.def = expr.length === 1 && expr[0].type === 'str' ? expr[0].value : raw;
        } else if (isWord(t, 'PRIMARY')) {
            column.pk = true;
            i += isWord(next, 'KEY') ? 2 : 1;
        } else if (isWord(t, 'UNIQUE')) {
            column.uq = true;
            i += isWord(next, 'KEY') ? 2 : 1;
        } else if (isWord(t, 'AUTO_INCREMENT', 'AUTOINCREMENT', 'IDENTITY')) {
            column.ai = true;
            i += isSym(next, '(') ? matchParen(d, i + 1) - i + 1 : 1;
        } else if (isWord(t, 'GENERATED')) {
            // GENERATED { ALWAYS | BY DEFAULT } AS IDENTITY [(옵션)]  /  GENERATED ALWAYS AS (식) [STORED]
            i += 1;
            while (i < d.length && !isWord(d[i], 'IDENTITY') && !isSym(d[i], '(')) i += 1;
            if (isWord(d[i], 'IDENTITY')) {
                column.ai = true;
                i += isSym(d[i + 1], '(') ? matchParen(d, i + 1) - i + 1 : 1;
            } else if (isSym(d[i], '(')) {
                i = matchParen(d, i) + 1;
                if (isWord(d[i], 'STORED', 'VIRTUAL')) i += 1;
            }
        } else if (isWord(t, 'COMMENT')) {
            i += 1;
            if (isSym(d[i], '=')) i += 1;
            if (d[i]?.type === 'str') {
                column.comment = d[i].value;
                i += 1;
            }
        } else if (isWord(t, 'REFERENCES')) {
            const ref = readName(d, i + 1);
            let parentCols = [];
            let j = ref.next;
            if (isSym(d[j], '(')) {
                const list = identList(d, j);
                parentCols = list.names;
                j = list.next;
            }
            relation = { name: '', childTable: tableName, childCols: [column.name], parentTable: ref.parts[ref.parts.length - 1], parentCols };
            // ON DELETE / ON UPDATE 동작은 읽지 않고 넘어간다
            while (j < d.length && (isWord(d[j], 'ON', 'DELETE', 'UPDATE', 'CASCADE', 'RESTRICT', 'SET', 'NULL', 'DEFAULT', 'NO', 'ACTION', 'MATCH', 'FULL', 'SIMPLE', 'DEFERRABLE', 'INITIALLY', 'DEFERRED', 'IMMEDIATE', 'NOT')
                && !(isWord(d[j], 'NOT') && isWord(d[j + 1], 'NULL')))) {
                j += 1;
            }
            i = j;
        } else if (isWord(t, 'CONSTRAINT')) {
            i += 2;
        } else if (isWord(t, 'CHECK')) {
            i = isSym(next, '(') ? matchParen(d, i + 1) + 1 : i + 1;
        } else if (isWord(t, 'COLLATE', 'CHARSET', 'ENCODE')) {
            i += 2;
        } else if (isWord(t, 'CHARACTER') && isWord(next, 'SET')) {
            i += 3;
        } else if (isWord(t, 'ON') && isWord(next, 'UPDATE')) {
            i += 3;
            if (isSym(d[i], '(')) i = matchParen(d, i) + 1;
        } else {
            i += 1;
        }
    }

    if (column.pk) column.nn = true;
    return { column, relation };
}

// 테이블 제약 한 줄 → { pk:[컬럼], unique:[컬럼들], relation } 중 해당하는 것
function parseConstraint(d, tableName) {
    let i = 0;
    let name = '';
    if (isWord(d[0], 'CONSTRAINT')) {
        name = d[1]?.value ?? '';
        i = 2;
    }

    const findOpen = (from) => {
        for (let k = from; k < d.length; k += 1) if (isSym(d[k], '(')) return k;
        return -1;
    };

    if (isWord(d[i], 'PRIMARY')) {
        const open = findOpen(i);
        return open < 0 ? {} : { pk: identList(d, open).names };
    }
    if (isWord(d[i], 'UNIQUE')) {
        const open = findOpen(i);
        return open < 0 ? {} : { unique: identList(d, open).names };
    }
    if (isWord(d[i], 'FOREIGN')) {
        const open = findOpen(i);
        if (open < 0) return {};
        const child = identList(d, open);
        let j = child.next;
        if (!isWord(d[j], 'REFERENCES')) return {};
        const ref = readName(d, j + 1);
        j = ref.next;
        const parentCols = isSym(d[j], '(') ? identList(d, j).names : [];
        return { relation: { name, childTable: tableName, childCols: child.names, parentTable: ref.parts[ref.parts.length - 1], parentCols } };
    }
    return {};
}

// ───────── 본체 ─────────
export function parseDdl(src) {
    const tokens = tokenize(src ?? '');
    const tables = new Map();       // 소문자 이름 → 테이블
    const relations = [];
    const warnings = [];
    const comments = [];            // COMMENT ON … : 모든 테이블을 읽은 뒤에 붙인다
    const skipped = new Map();      // 건너뛴 구문 종류 → 개수
    let statements = 0;

    const tableOf = (name) => tables.get(String(name).toLowerCase());
    const skip = (label) => skipped.set(label, (skipped.get(label) ?? 0) + 1);

    // 구문으로 나누기
    const stmts = [];
    let current = [];
    tokens.forEach((t) => {
        if (isSym(t, ';')) {
            if (current.length > 0) stmts.push(current);
            current = [];
        } else {
            current.push(t);
        }
    });
    if (current.length > 0) stmts.push(current);

    stmts.forEach((s) => {
        let i = 0;

        if (isWord(s[0], 'CREATE')) {
            i = 1;
            while (isWord(s[i], 'GLOBAL', 'LOCAL', 'TEMPORARY', 'TEMP', 'UNLOGGED', 'OR', 'REPLACE')) i += 1;

            // ── CREATE UNIQUE INDEX ──
            if (isWord(s[i], 'UNIQUE') && isWord(s[i + 1], 'INDEX')) {
                const on = s.findIndex((t) => isWord(t, 'ON'));
                if (on > 0) {
                    const target = readName(s, on + 1);
                    let open = target.next;
                    if (isWord(s[open], 'USING')) open += 2;            // ON 테이블 USING btree (컬럼)
                    if (isSym(s[open], '(')) {
                        const cols = identList(s, open).names;
                        const table = tableOf(target.parts[target.parts.length - 1]);
                        if (table && cols.length === 1) {
                            const col = table.columns.find((c) => c.name.toLowerCase() === cols[0].toLowerCase());
                            if (col) col.uq = true;
                        } else if (cols.length > 1) {
                            skip('복합 UNIQUE 인덱스');
                        }
                    }
                }
                statements += 1;
                return;
            }

            // ── CREATE TABLE ──
            if (isWord(s[i], 'TABLE')) {
                i += 1;
                if (isWord(s[i], 'IF') && isWord(s[i + 1], 'NOT') && isWord(s[i + 2], 'EXISTS')) i += 3;
                const nameInfo = readName(s, i);
                const tableName = nameInfo.parts[nameInfo.parts.length - 1];
                const open = nameInfo.next;

                if (!tableName || !isSym(s[open], '(')) {
                    warnings.push(`'${tableName ?? '?'}' 테이블은 컬럼 정의가 없어 건너뛰었습니다. (CREATE TABLE … AS / LIKE 는 지원하지 않습니다)`);
                    return;
                }

                const close = matchParen(s, open);
                const table = { name: tableName, comment: '', columns: [] };
                const pkCols = [];
                const uniques = [];

                splitTop(s.slice(open + 1, close)).forEach((d) => {
                    if (d.length === 0) return;
                    if (isWord(d[0], 'CONSTRAINT', 'PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL', 'EXCLUDE', 'LIKE')) {
                        const result = parseConstraint(d, tableName);
                        if (result.pk) pkCols.push(...result.pk);
                        if (result.unique) uniques.push(result.unique);
                        if (result.relation) relations.push(result.relation);
                        return;
                    }
                    if (!isName(d[0])) return;

                    const { column, relation } = parseColumn(src ?? '', d, tableName);
                    if (!column.type) {
                        warnings.push(`${tableName}.${column.name} : 타입을 읽지 못해 VARCHAR 로 처리했습니다.`);
                        column.type = 'VARCHAR';
                    }
                    table.columns.push(column);
                    if (relation) relations.push(relation);
                });

                // 테이블 옵션 : COMMENT = '…'
                for (let k = close + 1; k < s.length; k += 1) {
                    if (isWord(s[k], 'COMMENT')) {
                        const v = isSym(s[k + 1], '=') ? s[k + 2] : s[k + 1];
                        if (v?.type === 'str') table.comment = v.value;
                    }
                }

                const lower = (v) => v.toLowerCase();
                pkCols.forEach((name) => {
                    const col = table.columns.find((c) => lower(c.name) === lower(name));
                    if (col) {
                        col.pk = true;
                        col.nn = true;
                    }
                });
                uniques.forEach((cols) => {
                    if (cols.length === 1) {
                        const col = table.columns.find((c) => lower(c.name) === lower(cols[0]));
                        if (col) col.uq = true;
                    } else {
                        skip('복합 UNIQUE 제약');
                    }
                });

                if (tables.has(lower(tableName))) warnings.push(`'${tableName}' 테이블이 여러 번 정의되어 마지막 정의를 사용합니다.`);
                tables.set(lower(tableName), table);
                statements += 1;
                return;
            }

            skip(`CREATE ${s[i]?.up ?? ''}`.trim());
            return;
        }

        // ── ALTER TABLE x ADD … ──
        if (isWord(s[0], 'ALTER') && isWord(s[1], 'TABLE')) {
            i = 2;
            if (isWord(s[i], 'ONLY')) i += 1;
            if (isWord(s[i], 'IF') && isWord(s[i + 1], 'EXISTS')) i += 2;
            const nameInfo = readName(s, i);
            const tableName = nameInfo.parts[nameInfo.parts.length - 1];
            const table = tableOf(tableName);

            splitTop(s.slice(nameInfo.next)).forEach((action) => {
                // ALTER COLUMN x SET DEFAULT … : pg_dump 가 SERIAL 컬럼의 nextval 기본값을 이렇게 따로 둔다
                if (isWord(action[0], 'ALTER') && isWord(action[1], 'COLUMN') && isName(action[2]) && isWord(action[3], 'SET') && isWord(action[4], 'DEFAULT')) {
                    const col = table?.columns.find((c) => c.name.toLowerCase() === action[2].value.toLowerCase());
                    const raw = rawOf(src ?? '', action.slice(5));
                    if (col) {
                        if (/^nextval\(/i.test(raw)) col.ai = true;
                        else if (!/^null$/i.test(raw)) col.def = raw;
                    }
                    return;
                }
                if (!isWord(action[0], 'ADD')) {
                    skip('ALTER TABLE (ADD 가 아닌 변경)');
                    return;
                }
                const body = action.slice(1);
                if (!isWord(body[0], 'CONSTRAINT', 'PRIMARY', 'FOREIGN', 'UNIQUE')) {
                    skip('ALTER TABLE ADD (컬럼 / 인덱스 등)');
                    return;
                }
                const result = parseConstraint(body, tableName);
                if (result.pk && table) {
                    result.pk.forEach((name) => {
                        const col = table.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
                        if (col) {
                            col.pk = true;
                            col.nn = true;
                        }
                    });
                }
                if (result.unique && table && result.unique.length === 1) {
                    const col = table.columns.find((c) => c.name.toLowerCase() === result.unique[0].toLowerCase());
                    if (col) col.uq = true;
                }
                if (result.relation) relations.push(result.relation);
            });
            statements += 1;
            return;
        }

        // ── COMMENT ON TABLE / COLUMN ──
        if (isWord(s[0], 'COMMENT') && isWord(s[1], 'ON')) {
            const kind = s[2]?.up;
            if (kind === 'TABLE' || kind === 'COLUMN') {
                const target = readName(s, 3);
                const is = target.next;
                const value = isWord(s[is], 'IS') ? s[is + 1] : null;
                comments.push({ kind, parts: target.parts, text: value?.type === 'str' ? value.value : '' });
                statements += 1;
            } else {
                skip(`COMMENT ON ${kind ?? ''}`.trim());
            }
            return;
        }

        const label = (s[0]?.up ?? '') + (s[1]?.type === 'word' ? ` ${s[1].up}` : '');
        skip(label.trim() || '기타');
    });

    // COMMENT ON : 테이블을 다 읽은 뒤에 논리명(코멘트)으로 붙인다
    comments.forEach((c) => {
        if (c.kind === 'TABLE') {
            const table = tableOf(c.parts[c.parts.length - 1]);
            if (table) table.comment = c.text;
        } else if (c.parts.length >= 2) {
            const table = tableOf(c.parts[c.parts.length - 2]);
            const col = table?.columns.find((x) => x.name.toLowerCase() === c.parts[c.parts.length - 1].toLowerCase());
            if (col) col.comment = c.text;
        }
    });

    skipped.forEach((count, label) => warnings.push(`${label} ${count}건은 가져오지 않고 건너뛰었습니다.`));

    // 관계에서 부모 컬럼을 생략했으면 부모 테이블의 PK 로 채운다
    relations.forEach((rel) => {
        if (rel.parentCols.length === 0) {
            const parent = tableOf(rel.parentTable);
            rel.parentCols = (parent?.columns ?? []).filter((c) => c.pk).map((c) => c.name);
        }
    });

    return { tables: [...tables.values()], relations, warnings, statements };
}
