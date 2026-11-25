/**
 * 마이그레이션 (ASIS 프로젝트의 커밋 → TOBE 프로젝트의 커밋)
 *
 *   TOBE 컬럼마다 "넣을 값" 을 ASIS 컬럼으로 적은 규칙(이관식)을 모아 데이터 이관 SQL(INSERT … SELECT)을 만든다.
 *   JAS 는 SQL 을 실행하지 않는다. DBA 가 확인한 뒤 직접 실행한다.
 *
 *   rules = { asisSchema, tobeSchema, tables: { [TOBE tableId]: { sources: Source[] } } }
 *   Source = { tableId(ASIS 기준 테이블), joins:[{ tableId, type:'LEFT'|'INNER', on }], filter,
 *              columns:{ [TOBE columnId]: 규칙 }, groupBy, having, distinct, seqOrder }     (형식은 mapping.js 와 같다)
 *   원본(Source)이 둘 이상이면 UNION ALL 로 합친다.
 */
import { ident, quoteText, sortByDependency } from '@/js/ddl/generate.js';
import { buildCopy, compileSource } from '@/js/mig/mapping.js';

const str = (v) => (v == null ? '' : String(v).trim());
const lower = (v) => String(v ?? '').toLowerCase();
const isY = (v) => v === 'Y';

export const EMPTY_RULES = { asisSchema: '', tobeSchema: '', tables: {} };
export const emptySource = (tableId = '') => ({ tableId, joins: [], filter: '', columns: {}, groupBy: '', having: '', distinct: false, seqOrder: '' });

/** 서버 스냅샷을 화면에서 쓰는 모양으로 (없는 값은 채운다) */
export const toSnapshot = (raw) => ({ dbmsCd: String(raw?.dbmsCd ?? 'POSTGRESQL').toUpperCase(), tables: raw?.tables ?? [], relations: raw?.relations ?? [] });

/** mapping.js 가 쓰는 환경 : ASIS 테이블은 스냅샷에 있는 이름 그대로 읽고, 별칭은 테이블 이름을 쓴다 */
export function makeProjectEnv(asis, tobe, { dialect = tobe.dbmsCd, asisSchema = '', tobeSchema = '' } = {}) {
    const q = (name) => ident(name, dialect);
    const withSchema = (schema, name) => (str(schema) ? `${q(str(schema))}.${q(name)}` : q(name));
    const byId = new Map(asis.tables.map((t) => [t.tableId, t]));
    return {
        dialect, mysql: dialect === 'MYSQL', q,
        byName: true,        // 별칭 = 테이블 이름 (규칙의 A.userId 가 SQL 에도 그대로)
        autoCopy: false,     // 규칙을 적은 컬럼만 옮긴다
        diff: { asisDialect: asis.dbmsCd, tobeDialect: tobe.dbmsCd },
        fromName: (name) => withSchema(asisSchema, name),
        intoName: (name) => withSchema(tobeSchema, name),
        physical(tableId) {
            const t = byId.get(tableId);
            if (!t) return null;
            return {
                tableId, name: t.tableNm, label: t.tableNm, alter: false,
                columns: (t.columns ?? []).map((c) => ({ id: c.columnId, asisName: c.columnNm, name: c.columnNm, dataType: c.dataType, pk: isY(c.pkYn), raw: c })),
            };
        },
    };
}

/** 값을 반드시 넣어야 하는 컬럼 : NOT NULL(또는 PK) 인데 기본값 · 자동증가가 없는 것 */
export const isRequired = (c) => (isY(c.nnYn) || isY(c.pkYn)) && !str(c.defaultVal) && !isY(c.aiYn);

// 원본 가운데 내용이 있는 것 (막 추가하고 아무것도 안 한 원본은 SQL 에 넣지 않는다)
const liveSources = (mapping) => (mapping?.sources ?? []).filter((s) => s.tableId || Object.values(s.columns ?? {}).some((v) => str(v)));

/** TOBE 테이블의 진행 상황 : 규칙을 적은 컬럼 수, 빠진 필수 컬럼 */
export function tableStats(table, mapping) {
    const filled = new Set();
    (mapping?.sources ?? []).forEach((s) => Object.entries(s.columns ?? {}).forEach(([id, v]) => { if (str(v)) filled.add(id); }));
    const columns = table.columns ?? [];
    const done = columns.filter((c) => filled.has(c.columnId)).length;
    return { done, total: columns.length, missing: done === 0 ? [] : columns.filter((c) => isRequired(c) && !filled.has(c.columnId)) };
}

/** 규칙이 비어 있는 TOBE 컬럼 중 원본 테이블에 같은 이름이 있는 것은 "테이블.컬럼" 으로 채운다 → 바뀐 columns 와 채운 개수 */
export function autoFill(table, source, asis) {
    const byId = new Map(asis.tables.map((t) => [t.tableId, t]));
    const sources = [source.tableId, ...(source.joins ?? []).map((j) => j.tableId)].map((id) => byId.get(id)).filter(Boolean);
    const columns = { ...(source.columns ?? {}) };
    let count = 0;
    (table.columns ?? []).forEach((c) => {
        if (str(columns[c.columnId])) return;
        for (const t of sources) {
            const hit = (t.columns ?? []).find((x) => lower(x.columnNm) === lower(c.columnNm));
            if (hit) {
                const wrap = (name) => (/^[A-Za-z_ㄱ-ㆎ가-힣][\wㄱ-ㆎ가-힣]*$/.test(name) ? name : `[${name}]`);
                columns[c.columnId] = wrap(t.tableNm) === t.tableNm && wrap(hit.columnNm) === hit.columnNm ? `${t.tableNm}.${hit.columnNm}` : `[${t.tableNm}.${hit.columnNm}]`;
                count += 1;
                break;
            }
        }
    });
    return { columns, count };
}

/** 한 TOBE 테이블의 규칙에 있는 오류 (원본별 컴파일) */
export function tableErrors(table, mapping, env) {
    const sources = liveSources(mapping);
    const errors = [];
    sources.forEach((s, i) => {
        const r = compileSource({ tobe: table }, s, env, { multi: sources.length > 1 });
        r.errors.forEach((e) => errors.push(sources.length > 1 ? `원본 ${i + 1} · ${e}` : e));
    });
    return errors;
}

const commentOut = (sql) => sql.split('\n').map((line) => `-- ${line}`).join('\n');

/**
 * 이관 SQL 전체
 *   → { text, warnings, tableCount(만든 구문 수), blocked(오류로 주석 처리한 수), skipped(규칙이 없는 테이블) }
 */
export function buildScript({ asis, tobe, rules, dialect = tobe.dbmsCd, transaction = true, meta = {}, now = new Date() }) {
    const env = makeProjectEnv(asis, tobe, { dialect, asisSchema: rules.asisSchema, tobeSchema: rules.tobeSchema });
    const { q, mysql } = env;
    const asisById = new Map(asis.tables.map((t) => [t.tableId, t]));
    // 읽는 곳과 넣는 곳의 표기가 같으면 자기 자신을 복사하게 된다
    const targetNames = new Set(tobe.tables.map((t) => lower(env.intoName(t.tableNm))));

    const warnings = [];
    const warn = (text) => { if (!warnings.includes(text)) warnings.push(text); };
    const blocks = [];
    const skipped = [];
    let tableCount = 0;
    let blocked = 0;

    // 부모(참조되는) 테이블부터 넣는다
    sortByDependency(tobe.tables, tobe.relations).forEach((table) => {
        const mapping = rules.tables?.[table.tableId];
        if (tableStats(table, mapping).done === 0) { skipped.push(table.tableNm); return; }

        const sources = liveSources(mapping);
        const copy = buildCopy({ tobe: table }, { sources }, env);
        if (!copy) { skipped.push(table.tableNm); return; }

        const used = [...new Set(sources.flatMap((s) => [s.tableId, ...(s.joins ?? []).map((j) => j.tableId)]).map((id) => asisById.get(id)?.tableNm).filter(Boolean))];
        const selfCopy = used.filter((name) => targetNames.has(lower(env.fromName(name))));
        const notes = [...copy.notes];
        let isBlocked = copy.errors.length > 0;
        if (selfCopy.length > 0) {
            const text = `ASIS 와 TOBE 의 테이블 이름이 같습니다(${selfCopy.join(', ')}). 같은 곳에서 읽고 쓰게 되므로 ASIS / TOBE 스키마를 지정해 주세요.`;
            notes.unshift(`⚠ ${text}`);
            warn(`${table.tableNm} · ${text}`);
            isBlocked = true;
        }
        copy.warnings.forEach(warn);

        let { sql } = copy;
        // PostgreSQL : 자동증가 컬럼에 값을 직접 넣었으면 다음 번호를 맞춘다
        if (!mysql) {
            table.columns.filter((c) => isY(c.aiYn) && copy.provided.has(c.columnId)).forEach((c) => {
                const into = env.intoName(table.tableNm);
                sql += `\nSELECT setval(pg_get_serial_sequence(${quoteText(into)}, ${quoteText(c.columnNm)}), COALESCE((SELECT MAX(${q(c.columnNm)}) FROM ${into}), 0) + 1, false);`;
            });
        }
        if (isBlocked) blocked += 1;
        tableCount += 1;
        blocks.push([
            `-- ───── ${table.tableNm}  ←  ${used.join(', ') || '(원본 없음)'} ─────`,
            ...notes.map((n) => `--   ${n}`),
            ...(isBlocked ? ['--   [주석 처리됨] 위의 문제를 고친 뒤 다시 만들어 주세요.'] : []),
            isBlocked ? commentOut(sql) : sql,
        ].join('\n'));
    });

    if (asis.dbmsCd !== dialect) warn(`ASIS 의 DB 종류(${asis.dbmsCd})와 만드는 SQL(${dialect})이 다릅니다. 같은 DB 서버에서 두 테이블을 함께 읽고 쓸 수 있어야 실행됩니다.`);

    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const out = [
        '-- ============================================================',
        `-- 데이터 이관 SQL (${mysql ? 'MySQL' : 'PostgreSQL'})`,
        `-- ASIS : ${meta.asisLabel ?? '-'}`,
        `-- TOBE : ${meta.tobeLabel ?? '-'}`,
        `-- 만든 일시 : ${stamp}`,
        `-- 테이블 ${tableCount}개${blocked ? ` (그중 ${blocked}개는 문제가 있어 주석 처리)` : ''}${skipped.length ? ` / 규칙이 없는 TOBE 테이블 ${skipped.length}개` : ''}`,
        '--',
        '-- ※ JAS 는 이 SQL 을 실행하지 않습니다. DBA 가 내용을 확인한 뒤 직접 실행하세요.',
        '-- ※ ASIS 와 TOBE 테이블을 한 번에 읽고 쓸 수 있는 곳(같은 DB 서버)에서 실행해야 합니다.',
        '-- ※ TOBE 테이블에 이미 데이터가 있으면 키가 겹칠 수 있습니다. 실행 전에 확인하고 백업을 받아 두세요.',
        '-- ============================================================',
    ];
    if (warnings.length > 0) out.push('', '-- ───── 경고 ─────', ...warnings.map((w) => `-- ⚠ ${w}`));
    if (blocks.length === 0) out.push('', '-- 규칙을 적은 테이블이 없습니다.');
    else {
        if (transaction) out.push('', mysql ? 'START TRANSACTION;' : 'BEGIN;');
        blocks.forEach((b) => out.push('', b));
        if (transaction) out.push('', 'COMMIT;   -- 결과를 확인하고 문제가 있으면 COMMIT 대신 ROLLBACK; 하세요.');
    }
    if (skipped.length > 0) out.push('', `-- 규칙이 없어 만들지 않은 테이블 : ${skipped.join(', ')}`);

    return { text: `${out.join('\n')}\n`, warnings, tableCount, blocked, skipped };
}
