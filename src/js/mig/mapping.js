/**
 * 이관 규칙 → INSERT … SELECT
 *
 *   mapping : { sources: Source[] }         한 TOBE 테이블의 규칙
 *   Source  : {
 *       tableId   : ASIS 기준 테이블 id
 *       joins     : [{ tableId, on, type }]           다른 ASIS 테이블과 조인 (type: 'LEFT'(기본) | 'INNER', on 은 이관식)
 *       filter    : 읽을 행의 조건식 (이관식)          비우면 전부
 *       distinct  : true 면 SELECT DISTINCT (중복 행 제거)
 *       groupBy   : 'a, b' 쉼표로 나눈 이관식 목록 → GROUP BY (집계 함수 SUM · COUNT … 와 함께 쓴다)
 *       having    : 그룹에 거는 조건식
 *       seqOrder  : 'reg_dt DESC, id' SEQ() 번호를 매기는 순서 (기본은 기준 테이블의 PK 순서)
 *       columns   : { [TOBE columnId]: 이관식 }       비어 있는 컬럼은 옮기지 않는다
 *   }
 *   원본이 둘 이상이면 UNION ALL 로 합친다 (여러 테이블을 한 테이블로 합칠 때)
 *
 *   env (project.js 의 makeProjectEnv) :
 *     { dialect, mysql, q(이름 인용), tobeDialect, fromName(읽는 테이블 표기), intoName(넣는 테이블 표기),
 *       physical(ASIS tableId) → { name, columns:[{ name, dataType, pk }] } }
 *   별칭은 테이블 이름을 그대로 쓴다 (규칙에 적은 A.userId 가 SQL 에도 그대로 보인다)
 */
import { typeText } from '@/js/ddl/generate.js';
import { compileExpr, familyOf, ExprError, splitTopLevel } from '@/js/mig/expr.js';

const FAMILY_LABEL = { text: '글자', number: '숫자', date: '날짜', bool: '참/거짓' };
const isY = (v) => v === 'Y';
const str = (v) => (v == null ? '' : String(v).trim());

/**
 * 원본 하나를 컴파일 : TOBE 컬럼마다 SELECT 식을 만든다
 *   → { main, mainAlias, joins, cols: Map<columnId,{ sql, provided, error, hint }>, where, onList, groupBy, having, distinct,
 *       errors, warnings, raw }
 */
export function compileSource(table, src, env, { multi = false } = {}) {
    const { dialect, mysql, q } = env;
    const errors = [];
    const warnings = [];
    let raw = false;
    const main = env.physical(src.tableId);
    if (!main) return { main: null, joins: [], cols: new Map(), where: '', onList: [], errors: ['원본 테이블이 지정되지 않았거나 ASIS 에 없는 테이블입니다.'], warnings, raw };

    const joins = (src.joins ?? []).map((j) => {
        const part = env.physical(j.tableId);
        return { p: part, on: str(j.on), type: j.type === 'INNER' ? 'INNER' : 'LEFT', alias: part ? q(part.name) : '' };
    });
    joins.forEach((j, i) => { if (!j.p) errors.push(`조인 ${i + 1} : 테이블이 지정되지 않았습니다.`); });
    const live = joins.filter((j) => j.p);
    const mainAlias = q(main.name);
    const parts = [{ p: main, alias: mainAlias }, ...live.map((j) => ({ p: j.p, alias: j.alias }))];

    const refOf = (part, col) => ({ sql: `${part.alias}.${q(col.name)}`, type: familyOf(col.dataType) });
    const find = (part, name) => part.p.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
    const columnNames = (part) => part.p.columns.map((c) => c.name).join(', ');

    const ctx = {
        dialect,
        orderBy: main.columns.filter((c) => c.pk).map((c) => `${mainAlias}.${q(c.name)}`).join(', '),
        col(qual, name, pos) {
            if (qual) {
                const part = parts.find((x) => x.p.name.toLowerCase() === qual.toLowerCase());
                if (!part) throw new ExprError(`테이블 '${qual}' 은(는) 이 원본에 없습니다. (사용 가능: ${parts.map((x) => x.p.name).join(', ')})`, pos);
                const col = find(part, name);
                if (!col) throw new ExprError(`${part.p.name} 에 컬럼 '${name}' 이(가) 없습니다. (컬럼: ${columnNames(part)})`, pos);
                return refOf(part, col);
            }
            // 테이블을 안 적은 이름은 기준 테이블에서 먼저 찾고, 없으면 조인한 테이블 중 하나에만 있을 때 그것을 쓴다
            const hit = find(parts[0], name);
            if (hit) return refOf(parts[0], hit);
            const others = parts.slice(1).map((part) => ({ part, col: find(part, name) })).filter((x) => x.col);
            if (others.length === 1) return refOf(others[0].part, others[0].col);
            if (others.length > 1) throw new ExprError(`컬럼 '${name}' 이(가) 여러 테이블에 있습니다. 테이블명.${name} 처럼 써 주세요.`, pos);
            throw new ExprError(`ASIS 컬럼 '${name}' 을(를) 찾을 수 없습니다. (${main.name} 의 컬럼: ${columnNames(parts[0])})`, pos);
        },
    };

    const run = (text, label) => {
        const r = compileExpr(text, ctx);
        if (!r.ok) { errors.push(`${label} : ${r.error}`); return r; }
        if (r.raw) raw = true;
        return r;
    };

    // SEQ() 번호 순서 : 직접 지정이 없으면 기준 테이블의 PK 순서. 그룹으로 묶을 때는 PK 순서가 의미 없으므로 비운다
    const groupList = splitTopLevel(src.groupBy).map((text) => ({ text, ...run(text, `그룹 ${text}`) }));
    const seqList = splitTopLevel(src.seqOrder).map((text) => {
        const m = /^(.*?)(?:\s+(ASC|DESC))?$/is.exec(text);
        const r = run(m[1], `번호 순서 ${text}`);
        return { ok: r.ok, sql: r.ok ? `${r.sql}${m[2] ? ` ${m[2].toUpperCase()}` : ''}` : '' };
    });
    if (seqList.length > 0) ctx.orderBy = seqList.filter((x) => x.ok).map((x) => x.sql).join(', ');
    else if (groupList.length > 0) ctx.orderBy = '';

    const where = str(src.filter) ? run(src.filter, '조건') : null;
    const onList = live.map((j, i) => {
        if (!j.on) { errors.push(`조인 ${i + 1} (${j.p.name}) : ON 조건이 비어 있습니다.`); return { ok: false, error: 'ON 조건이 비어 있습니다.', pos: 0 }; }
        return run(j.on, `조인 ${i + 1} (${j.p.name}) 조건`);
    });
    const having = str(src.having) ? run(src.having, '그룹 조건') : null;

    const cols = new Map();
    const usedRefs = [];      // 집계 밖에서 쓴 컬럼 (GROUP BY 에 있어야 한다)
    let anyAgg = false;
    (table.columns ?? []).forEach((c) => {
        const text = str(src.columns?.[c.columnId]);
        if (!text) { cols.set(c.columnId, { sql: '', provided: false }); return; }

        const r = run(text, `${c.columnNm}`);
        if (!r.ok) { cols.set(c.columnId, { sql: 'NULL /* ← 식 오류 */', provided: true, error: r.error }); return; }
        if (r.agg) anyAgg = true;
        r.refs.filter((x) => !x.inAgg).forEach((ref) => usedRefs.push({ col: c.columnNm, ref }));

        const fam = familyOf(c.dataType);
        const differs = fam !== 'text' && fam !== 'unknown' && r.type !== fam;
        let { sql } = r;
        if (!mysql) {
            // UNION 은 가지마다 타입이 같아야 한다
            if (multi && fam === 'text' && r.type !== 'text') sql = `CAST(${sql} AS TEXT)`;
            else if (differs) sql = `CAST(${sql} AS ${typeText(c, dialect, env.tobeDialect)})`;
        }
        // 식 결과와 TOBE 컬럼의 종류가 다르면 값에 따라 변환이 실패할 수 있다
        let hint = '';
        if (differs && r.type !== 'unknown') {
            hint = `식 결과는 ${FAMILY_LABEL[r.type]}인데 ${c.columnNm} 은(는) ${FAMILY_LABEL[fam]} 컬럼입니다. 값이 변환되지 않으면 실행이 실패합니다.`;
            warnings.push(`${c.columnNm} : ${hint}`);
        }
        cols.set(c.columnId, { sql, provided: true, hint });
    });

    // 집계 · 그룹을 쓰면 집계하지 않는 컬럼은 GROUP BY 에 있어야 한다 (DB 가 실행할 때 거부한다)
    if (groupList.length > 0 || anyAgg || having) {
        const inGroup = new Set(groupList.filter((g) => g.ok).map((g) => g.sql));
        const flagged = new Set();
        usedRefs.forEach(({ col, ref }) => {
            const { sql } = ctx.col(ref.q, ref.name, 0);
            if (!inGroup.has(sql) && !flagged.has(`${col}|${sql}`)) {
                flagged.add(`${col}|${sql}`);
                warnings.push(`${col} : 집계하지 않는 컬럼 ${sql} 이(가) 그룹(GROUP BY) 에 없습니다. 그룹에 넣거나 MIN · MAX 로 감싸야 실행됩니다.`);
            }
        });
    }

    return { main, mainAlias, joins: live, cols, where, onList, groupBy: groupList, having, distinct: !!src.distinct, errors, warnings, raw };
}

/**
 * 한 TOBE 테이블의 데이터 이관 SQL
 *   → { sql, notes, provided: Set<columnId>, warnings, errors } | null (이관할 컬럼이 없을 때)
 */
export function buildCopy(table, mapping, env) {
    const { mysql, q } = env;
    const multi = mapping.sources.length > 1;
    const compiled = mapping.sources.map((src) => compileSource(table, src, env, { multi }));

    const warnings = [];
    const compileWarnings = [];
    const notes = [];
    const errors = [];
    compiled.forEach((c, i) => {
        c.errors.forEach((e) => errors.push(multi ? `원본 ${i + 1} · ${e}` : e));
        compileWarnings.push(...c.warnings);
    });

    // 어느 원본에서든 값이 들어오는 컬럼 + 값이 꼭 필요한데 아무도 안 채우는 컬럼(NULL 자리표시)
    const provided = new Set();
    compiled.forEach((c) => c.cols.forEach((v, id) => { if (v.provided) provided.add(id); }));
    const missing = [];
    const targets = (table.columns ?? []).filter((c) => {
        if (provided.has(c.columnId)) return true;
        const need = (isY(c.nnYn) || isY(c.pkYn)) && !str(c.defaultVal) && !isY(c.aiYn);
        if (need) missing.push(c);
        return need;
    });
    if (targets.length === 0) return null;

    // FROM / JOIN 에 쓰는 테이블 표기 : 스키마를 붙이고, 별칭이 표기와 다를 때만 별칭을 단다
    const tableRef = (name, alias) => {
        const full = env.fromName(name);
        return alias !== full ? `${full} ${alias}` : full;
    };
    const selects = compiled.map((c, i) => {
        if (!c.main) return `-- (원본 ${i + 1} 을 만들 수 없습니다)`;
        const list = targets.map((col) => {
            const v = c.cols.get(col.columnId);
            if (v?.provided) return v.sql;
            return missing.includes(col) ? 'NULL /* ← 값을 지정해야 합니다 */' : 'NULL';
        });
        const lines = [`SELECT ${c.distinct ? 'DISTINCT ' : ''}${list.join(', ')}`, `FROM ${tableRef(c.main.name, c.mainAlias)}`];
        c.joins.forEach((j, k) => {
            const on = c.onList[k];
            lines.push(`${j.type} JOIN ${tableRef(j.p.name, j.alias)} ON ${on?.ok ? on.sql : 'FALSE /* ← 조건 오류 */'}`);
        });
        // 조건에 오류가 있어도 조건 없이 전부 복사하지 않도록 FALSE 로 막아 둔다
        if (c.where) lines.push(`WHERE ${c.where.ok ? c.where.sql : 'FALSE /* ← 조건 오류 */'}`);
        if (c.groupBy.length > 0) lines.push(`GROUP BY ${c.groupBy.map((g) => (g.ok ? g.sql : 'NULL /* ← 그룹 식 오류 */')).join(', ')}`);
        if (c.having) lines.push(`HAVING ${c.having.ok ? c.having.sql : 'FALSE /* ← 조건 오류 */'}`);
        return lines.join('\n');
    });

    const into = env.intoName(table.tableNm);
    const names = [...new Set(compiled.filter((c) => c.main).map((c) => c.main.name))];
    notes.push(`읽는 곳: ${names.join(', ')}. 건수를 비교해 보세요: SELECT COUNT(*) FROM ${into};`);
    if (compiled.some((c) => c.raw)) notes.push(`RAW 로 직접 쓴 SQL 이 있습니다. ${mysql ? 'MySQL' : 'PostgreSQL'} 문법이 맞는지 확인하세요.`);
    if (multi && mapping.sources.some((s) => Object.values(s.columns ?? {}).some((e) => /\bSEQ\s*\(/i.test(String(e))))) {
        notes.push('원본이 여러 개라 SEQ() 번호가 원본마다 1 부터 다시 시작합니다. 키가 겹치지 않는지 확인하세요.');
    }
    missing.forEach((col) => {
        notes.push(`${col.columnNm} : 필수(NOT NULL) 컬럼인데 값이 없습니다. NULL 부분을 채울 값으로 바꿔야 실행됩니다.`);
        warnings.push(`${table.tableNm}.${col.columnNm} : 필수(NOT NULL) 컬럼의 이관 값을 직접 지정해야 합니다.`);
    });
    errors.forEach((e) => { notes.push(`⚠ ${e}`); warnings.push(`${table.tableNm} · ${e}`); });
    compileWarnings.forEach((w) => { notes.push(w); warnings.push(`${table.tableNm} · ${w}`); });

    const sql = `INSERT INTO ${into} (${targets.map((c) => q(c.columnNm)).join(', ')})\n${selects.join('\nUNION ALL\n')};`;
    return { sql, notes, provided, warnings, errors };
}
