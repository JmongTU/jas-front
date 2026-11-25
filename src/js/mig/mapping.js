/**
 * 데이터 이관 규칙 (매핑) → INSERT … SELECT
 *
 *   mappings : Map<TOBE tableId, { sources: Source[] }>
 *   Source   : {
 *       tableId   : ASIS 테이블 id (어디서 읽을지)
 *       filter    : 읽을 행의 조건식 (이관식)          비우면 전부
 *       joins     : [{ tableId, on, type }]           다른 ASIS 테이블과 조인 (type: 'LEFT'(기본) | 'INNER', on 은 이관식)
 *       distinct  : true 면 SELECT DISTINCT (중복 행 제거)
 *       groupBy   : 'a, b' 쉼표로 나눈 이관식 목록 → GROUP BY (집계 함수 SUM · COUNT … 와 함께 쓴다)
 *       having    : 그룹에 거는 조건식
 *       seqOrder  : 'reg_dt DESC, id' SEQ() 번호를 매기는 순서 (기본은 원본 PK 순서)
 *       columns   : { [TOBE columnId]: 이관식 }       비어 있으면 기본 규칙
 *   }
 *   원본이 둘 이상이면 UNION ALL 로 합친다 (여러 테이블을 한 테이블로 합칠 때)
 *
 *   기본 규칙 (식을 비운 컬럼) : 같은 테이블이면 같은 컬럼(id 기준), 다른 테이블이면 같은 이름의 컬럼을 그대로 복사한다.
 *   읽는 위치 : 변환식이 있어 새로 만드는 테이블은 옛 테이블이 _bak 이름으로 남아 있으므로 거기서 읽고,
 *               ALTER 로 바뀌는 테이블은 이름 · 컬럼명이 이미 TOBE 로 바뀐 상태로 읽는다.
 */
import { ident, typeText } from '@/js/ddl/generate.js';
import { compileExpr, familyOf, ExprError, splitTopLevel } from '@/js/mig/expr.js';

const FAMILY_LABEL = { text: '글자', number: '숫자', date: '날짜', bool: '참/거짓' };
const isY = (v) => v === 'Y';
const str = (v) => (v == null ? '' : String(v).trim());

export const backupName = (name) => (`${name}_bak`.length > 60 ? `${name.slice(0, 56)}_bak` : `${name}_bak`);
export const hasMapping = (mappings, key) => (mappings?.get(key)?.sources?.length ?? 0) > 0;

/** 변경된 테이블을 새로 만들어 이관하는가 (직접 고른 경우 + 변환 규칙이 있는 경우) */
export const isRecreate = (t, modes, mappings) => t.state === 'MODIFY' && (modes?.get(t.key) === 'RECREATE' || hasMapping(mappings, t.key));

/**
 * 이관 시점에 ASIS 테이블이 DB 에서 어떤 모습인지 계산하는 환경
 */
export function makeEnv(diff, { dialect = diff.tobeDialect, excluded = new Set(), modes = new Map(), mappings = new Map() } = {}) {
    const mysql = dialect === 'MYSQL';
    const q = (name) => ident(name, dialect);
    const stateById = new Map(diff.tables.map((t) => [t.key, t]));

    function physical(tableId) {
        const t = stateById.get(tableId);
        if (!t?.asis) return null;
        const active = t.state !== 'SAME' && !excluded.has(t.key);
        let name = t.asis.tableNm;
        let alter = false;
        if (active && t.state === 'MODIFY') {
            if (isRecreate(t, modes, mappings)) name = backupName(t.asis.tableNm);
            else { name = t.tobe.tableNm; alter = true; }
        }
        const columns = (t.asis.columns ?? []).map((c) => {
            const m = alter ? (t.columns ?? []).find((x) => x.asis?.columnId === c.columnId && x.tobe) : null;
            return {
                id: c.columnId, asisName: c.columnNm, name: m ? m.tobe.columnNm : c.columnNm,
                dataType: m ? m.tobe.dataType : c.dataType, typeChanged: !!m?.changes?.includes('type'), pk: isY(c.pkYn), raw: c,
            };
        });
        return { tableId, name, label: t.asis.tableNm, columns, alter };
    }
    return { diff, dialect, mysql, q, physical, stateById };
}

/**
 * 원본 하나를 컴파일 : TOBE 컬럼마다 SELECT 식을 만든다
 *   → { main, joins, cols: Map<columnId,{sql, provided, custom, error}>, where, onList, errors, raw }
 */
export function compileSource(t, src, env, { multi = false } = {}) {
    const { diff, dialect, mysql, q } = env;
    const errors = [];
    let raw = false;
    const main = env.physical(src.tableId);
    if (!main) return { main: null, joins: [], cols: new Map(), where: '', onList: [], errors: ['원본 테이블이 지정되지 않았거나 ASIS 에 없는 테이블입니다.'], raw };

    // env.byName : 별칭을 테이블 이름 그대로 쓴다 (규칙에 적은 A.userId 가 SQL 에도 그대로 보이도록)
    const joins = (src.joins ?? []).map((j, i) => {
        const part = env.physical(j.tableId);
        return { p: part, on: str(j.on), type: j.type === 'INNER' ? 'INNER' : 'LEFT', alias: env.byName && part ? q(part.label) : `j${i + 1}` };
    });
    const mainAlias = env.byName ? q(main.label) : 's';
    joins.forEach((j, i) => { if (!j.p) errors.push(`조인 ${i + 1} : 테이블이 지정되지 않았습니다.`); });
    const live = joins.filter((j) => j.p);
    const qualify = !!env.byName || live.length > 0;
    const parts = [{ p: main, alias: mainAlias }, ...live.map((j) => ({ p: j.p, alias: j.alias }))];
    const noted = new Set();
    const warnings = [];

    const refOf = (part, col) => {
        if (part.p.alter && col.typeChanged && !noted.has(`${part.p.label}.${col.asisName}`)) {
            noted.add(`${part.p.label}.${col.asisName}`);
            warnings.push(`${part.p.label}.${col.asisName} : 이 컬럼은 ALTER 로 타입이 바뀐 뒤의 값을 읽습니다.`);
        }
        return { sql: qualify ? `${part.alias}.${q(col.name)}` : q(col.name), type: familyOf(col.dataType) };
    };
    const find = (part, name) => part.p.columns.find((c) => c.asisName.toLowerCase() === name.toLowerCase());

    const ctx = {
        dialect,
        orderBy: main.columns.filter((c) => c.pk).map((c) => (qualify ? `${mainAlias}.${q(c.name)}` : q(c.name))).join(', '),
        col(qual, name, pos) {
            if (qual) {
                const part = parts.find((x) => x.p.label.toLowerCase() === qual.toLowerCase());
                if (!part) throw new ExprError(`테이블 '${qual}' 은(는) 이 원본에 없습니다. (사용 가능: ${parts.map((x) => x.p.label).join(', ')})`, pos);
                const col = find(part, name);
                if (!col) throw new ExprError(`${part.p.label} 에 컬럼 '${name}' 이(가) 없습니다. (컬럼: ${part.p.columns.map((c) => c.asisName).join(', ')})`, pos);
                return refOf(part, col);
            }
            const hit = find(parts[0], name);
            if (hit) return refOf(parts[0], hit);
            const others = parts.slice(1).map((part) => ({ part, col: find(part, name) })).filter((x) => x.col);
            if (others.length === 1) return refOf(others[0].part, others[0].col);
            if (others.length > 1) throw new ExprError(`컬럼 '${name}' 이(가) 여러 테이블에 있습니다. 테이블명.${name} 처럼 써 주세요.`, pos);
            throw new ExprError(`ASIS 컬럼 '${name}' 을(를) 찾을 수 없습니다. (${main.label} 의 컬럼: ${main.columns.map((c) => c.asisName).join(', ')})`, pos);
        },
    };

    const run = (text, label) => {
        const r = compileExpr(text, ctx);
        if (!r.ok) { errors.push(`${label} : ${r.error}`); return r; }
        if (r.raw) raw = true;
        return r;
    };

    // SEQ() 번호 순서 : 직접 지정이 없으면 원본 PK 순서. 그룹으로 묶을 때는 PK 순서가 의미 없으므로 비운다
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
        if (!j.on) { errors.push(`조인 ${i + 1} (${j.p.label}) : ON 조건이 비어 있습니다.`); return { ok: false, error: 'ON 조건이 비어 있습니다.', pos: 0 }; }
        return run(j.on, `조인 ${i + 1} (${j.p.label}) 조건`);
    });

    const having = str(src.having) ? run(src.having, '그룹 조건') : null;
    const ownAsisId = t.asis?.tableId;
    const cols = new Map();
    const usedRefs = [];      // 집계 밖에서 쓴 컬럼 (GROUP BY 에 있어야 한다)
    let anyAgg = false;
    (t.tobe.columns ?? []).forEach((c) => {
        const text = str(src.columns?.[c.columnId]);
        const fam = familyOf(c.dataType);
        if (text) {
            const r = run(text, `${c.columnNm}`);
            if (!r.ok) { cols.set(c.columnId, { sql: 'NULL /* ← 식 오류 */', provided: true, custom: true, error: r.error, pos: r.pos }); return; }
            if (r.agg) anyAgg = true;
            r.refs.filter((x) => !x.inAgg).forEach((x) => usedRefs.push({ col: c.columnNm, ref: x }));
            let sql = r.sql;
            if (!mysql) {
                if (multi) {
                    // UNION 은 가지마다 타입이 같아야 한다
                    if (fam === 'text' && r.type !== 'text') sql = `CAST(${sql} AS TEXT)`;
                    else if (fam !== 'text' && fam !== 'unknown' && r.type !== fam) sql = `CAST(${sql} AS ${typeText(c, dialect, diff.tobeDialect)})`;
                } else if (fam !== 'text' && fam !== 'unknown' && r.type !== fam) {
                    sql = `CAST(${sql} AS ${typeText(c, dialect, diff.tobeDialect)})`;
                }
            }
            // 식 결과와 TOBE 컬럼의 종류가 다르면 값에 따라 변환이 실패할 수 있다
            let hint = '';
            if (r.type !== 'unknown' && fam !== 'unknown' && fam !== 'text' && r.type !== fam) {
                hint = `식 결과는 ${FAMILY_LABEL[r.type]}인데 ${c.columnNm} 은(는) ${FAMILY_LABEL[fam]} 컬럼입니다. 값이 변환되지 않으면 실행이 실패합니다.`;
                warnings.push(`${c.columnNm} : ${hint}`);
            }
            cols.set(c.columnId, { sql, provided: true, custom: true, hint });
            return;
        }
        // 기본 규칙 (env.autoCopy 가 false 면 쓰지 않는다 : 규칙을 적은 컬럼만 옮긴다)
        if (env.autoCopy === false) { cols.set(c.columnId, { sql: '', provided: false }); return; }
        const before = src.tableId === ownAsisId
            ? main.columns.find((x) => x.id === c.columnId)
            : main.columns.find((x) => x.asisName.toLowerCase() === c.columnNm.toLowerCase());
        if (!before) { cols.set(c.columnId, { sql: '', provided: false }); return; }
        const ref = qualify ? `${mainAlias}.${q(before.name)}` : q(before.name);
        usedRefs.push({ col: c.columnNm, sql: ref });
        const changed = typeText(before.raw, dialect, diff.asisDialect) !== typeText(c, dialect, diff.tobeDialect);
        cols.set(c.columnId, { sql: !mysql && changed ? `CAST(${ref} AS ${typeText(c, dialect, diff.tobeDialect)})` : ref, provided: true, custom: false });
    });

    // 집계 · 그룹을 쓰면 집계하지 않는 컬럼은 GROUP BY 에 있어야 한다 (DB 가 실행할 때 거부한다)
    const grouped = groupList.length > 0 || anyAgg || !!having;
    if (grouped) {
        const inGroup = new Set(groupList.filter((g) => g.ok).map((g) => g.sql));
        const flagged = new Set();
        usedRefs.forEach((u) => {
            let sql = u.sql;
            if (!sql) { try { sql = ctx.col(u.ref.q, u.ref.name, 0).sql; } catch { return; } }
            if (!inGroup.has(sql) && !flagged.has(`${u.col}|${sql}`)) {
                flagged.add(`${u.col}|${sql}`);
                warnings.push(`${u.col} : 집계하지 않는 컬럼 ${sql} 이(가) 그룹(GROUP BY) 에 없습니다. 그룹에 넣거나 MIN · MAX 로 감싸야 실행됩니다.`);
            }
        });
    }

    return {
        main, mainAlias, joins: live, qualify, cols, where, onList, errors, raw, warnings, having,
        groupBy: groupList, distinct: !!src.distinct,
    };
}

/**
 * 한 TOBE 테이블의 데이터 이관 SQL
 *   → { sql, notes, risk, provided: Set<columnId>, warnings, errors } | null (이관할 컬럼이 없을 때)
 */
export function buildCopy(t, mapping, env) {
    const { dialect, mysql, q } = env;
    const tobe = t.tobe;
    const multi = mapping.sources.length > 1;
    const compiled = mapping.sources.map((src) => compileSource(t, src, env, { multi }));

    const warnings = [];
    const compileWarnings = [];
    const notes = [];
    const errors = [];
    compiled.forEach((c, i) => {
        const tag = multi ? `원본 ${i + 1}` : '';
        c.errors.forEach((e) => errors.push(tag ? `${tag} · ${e}` : e));
        (c.warnings ?? []).forEach((w) => compileWarnings.push(w));
    });

    // 어느 원본에서든 값이 들어오는 컬럼 + 값이 꼭 필요한데 아무도 안 채우는 컬럼(NULL 자리표시)
    const provided = new Set();
    compiled.forEach((c) => c.cols.forEach((v, id) => { if (v.provided) provided.add(id); }));
    const missing = [];
    const targets = (tobe.columns ?? []).filter((c) => {
        if (provided.has(c.columnId)) return true;
        const need = (isY(c.nnYn) || isY(c.pkYn)) && !str(c.defaultVal) && !isY(c.aiYn);
        if (need) missing.push(c);
        return need;
    });
    if (targets.length === 0) return null;

    // FROM / JOIN 에 쓰는 테이블 표기 : 스키마를 붙이고, 별칭이 표기와 다를 때만 별칭을 단다
    const tableRef = (name, alias) => {
        const full = env.fromName ? env.fromName(name) : q(name);
        return alias && alias !== full ? `${full} ${alias}` : full;
    };
    const selects = mapping.sources.map((src, i) => {
        const c = compiled[i];
        if (!c.main) return `-- (원본 ${i + 1} 을 만들 수 없습니다)`;
        const list = targets.map((col) => {
            const v = c.cols.get(col.columnId);
            if (v?.provided) return v.sql;
            return missing.includes(col) ? 'NULL /* ← 값을 지정해야 합니다 */' : 'NULL';
        });
        const lines = [`SELECT ${c.distinct ? 'DISTINCT ' : ''}${list.join(', ')}`, `FROM ${tableRef(c.main.name, c.qualify ? c.mainAlias : '')}`];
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

    const into = env.intoName ? env.intoName(tobe.tableNm) : q(tobe.tableNm);
    const names = [...new Set(compiled.filter((c) => c.main).map((c) => c.main.name))];
    notes.push(`읽는 곳: ${names.join(', ')}. 건수를 비교해 보세요: SELECT COUNT(*) FROM ${into};`);
    if (compiled.some((c) => c.raw)) notes.push(`RAW 로 직접 쓴 SQL 이 있습니다. ${mysql ? 'MySQL' : 'PostgreSQL'} 문법이 맞는지 확인하세요.`);
    if (multi && mapping.sources.some((s) => Object.values(s.columns ?? {}).some((e) => /\bSEQ\s*\(/i.test(String(e))))) {
        notes.push('원본이 여러 개라 SEQ() 번호가 원본마다 1 부터 다시 시작합니다. 키가 겹치지 않는지 확인하세요.');
    }
    missing.forEach((col) => {
        notes.push(`${col.columnNm} : 필수(NOT NULL) 컬럼인데 값이 없습니다. NULL 부분을 채울 값으로 바꿔야 실행됩니다.`);
        warnings.push(`${tobe.tableNm}.${col.columnNm} : 필수(NOT NULL) 컬럼의 이관 값을 직접 지정해야 합니다.`);
    });
    errors.forEach((e) => { notes.push(`⚠ ${e}`); warnings.push(`${tobe.tableNm} · ${e}`); });
    compileWarnings.forEach((w) => { notes.push(w); warnings.push(`${tobe.tableNm} · ${w}`); });

    const sql = `INSERT INTO ${into} (${targets.map((c) => q(c.columnNm)).join(', ')})\n${selects.join('\nUNION ALL\n')};`;
    return { sql, notes, risk: errors.length > 0 ? 'DANGER' : 'CAUTION', provided, warnings, errors };
}
