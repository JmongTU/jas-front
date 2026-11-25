import { useEffect, useMemo, useRef, useState } from "react";
import { FUNCTION_DOCS } from "@/js/mig/expr.js";
import { compileSource } from "@/js/mig/mapping.js";
import { autoFill, emptySource, isRequired, makeProjectEnv, tableErrors, tableStats } from "@/js/mig/project.js";

const GROUPS = ['문자', '변환', '값 선택', '숫자', '날짜', '집계', '기타'];
const typeLabel = (c) => `${String(c.dataType ?? '').toUpperCase()}${c.dataLen ? `(${c.dataLen})` : ''}`;
const flags = (c) => [c.pkYn === 'Y' && 'PK', c.nnYn === 'Y' && c.pkYn !== 'Y' && 'NN', c.aiYn === 'Y' && '자동증가'].filter(Boolean).join(' ');
const SIMPLE_NAME = /^[A-Za-z_ㄱ-ㆎ가-힣][\wㄱ-ㆎ가-힣]*$/;
const refText = (table, column) => (SIMPLE_NAME.test(table) && SIMPLE_NAME.test(column) ? `${table}.${column}` : `[${table}.${column}]`);

/**
 * ② 테이블 · 컬럼 규칙
 *   왼쪽에서 TOBE 테이블을 고르고, 그 테이블에 쓸 ASIS 테이블을 추가한 뒤, TOBE 컬럼을 눌러 "넣을 값" 을 적는다.
 *   오른쪽 ASIS 컬럼을 누르면 마지막으로 커서가 있던 칸에 "테이블.컬럼" 이 들어간다.
 */
export default function MigWorkbench({ asis, tobe, rules, onRules, ui, onUi }) {
    const table = tobe.tables.find((t) => t.tableId === ui.tableId) ?? tobe.tables[0];
    const saved = rules.tables[table?.tableId]?.sources;
    const sources = saved?.length ? saved : [emptySource()];
    const srcIndex = Math.min(ui.srcIndex ?? 0, sources.length - 1);
    const src = sources[srcIndex];
    const column = table?.columns.find((c) => c.columnId === ui.columnId) ?? table?.columns[0];

    const [help, setHelp] = useState(false);
    const [advanced, setAdvanced] = useState(false);
    const [notice, setNotice] = useState('');
    const ruleRef = useRef(null);
    const active = useRef(null);          // 마지막으로 커서가 있던 입력칸 { el, apply }

    // 입력칸의 갱신은 늦게 불려도 지금 고른 테이블 · 원본 · 컬럼에 적용되도록 ref 로 읽는다
    const latest = useRef({});
    latest.current = { tableId: table?.tableId, srcIndex, columnId: column?.columnId };

    function updateSources(fn) {
        const { tableId } = latest.current;
        onRules((prev) => {
            const cur = prev.tables[tableId]?.sources;
            const next = fn(cur?.length ? cur : [emptySource()]);
            return { ...prev, tables: { ...prev.tables, [tableId]: { sources: next } } };
        });
    }
    const updateSource = (fn) => {
        const { srcIndex: index } = latest.current;
        updateSources((list) => list.map((s, i) => (i === index ? fn(s) : s)));
    };
    const setRule = (value) => {
        const { columnId } = latest.current;
        updateSource((s) => ({ ...s, columns: { ...s.columns, [columnId]: value } }));
    };
    const field = (name) => (value) => updateSource((s) => ({ ...s, [name]: value }));
    const setJoin = (k, patch) => updateSource((s) => ({ ...s, joins: s.joins.map((j, n) => (n === k ? { ...j, ...patch } : j)) }));

    // 테이블 · 컬럼 · 원본을 바꾸면 삽입 대상은 다시 규칙 입력칸
    useEffect(() => { active.current = null; setNotice(''); }, [table?.tableId, srcIndex, column?.columnId]);

    function insert(text, back = 0) {
        const cur = active.current?.el?.isConnected ? active.current : { el: ruleRef.current, apply: setRule };
        const { el } = cur;
        if (!el) return;
        const a = el.selectionStart ?? el.value.length;
        const b = el.selectionEnd ?? a;
        cur.apply(el.value.slice(0, a) + text + el.value.slice(b));
        const caret = a + text.length - back;
        requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); });
    }
    const track = (apply) => (e) => { active.current = { el: e.target, apply }; };
    const keepFocus = (e) => e.preventDefault();   // 버튼을 눌러도 입력칸의 커서가 유지되도록

    const env = useMemo(() => makeProjectEnv(asis, tobe, { asisSchema: rules.asisSchema, tobeSchema: rules.tobeSchema }), [asis, tobe, rules.asisSchema, rules.tobeSchema]);
    const compiled = useMemo(
        () => (table && src.tableId ? compileSource({ tobe: table }, src, env, { multi: sources.length > 1 }) : null),
        [table, src, env, sources.length],
    );
    const stats = useMemo(() => new Map(tobe.tables.map((t) => {
        const mapping = rules.tables[t.tableId];
        const s = tableStats(t, mapping);
        return [t.tableId, { ...s, errors: s.done > 0 ? tableErrors(t, mapping, env).length : 0 }];
    })), [tobe, rules, env]);

    if (!table) return <div className="card ddl-empty">TOBE 커밋에 테이블이 없습니다.</div>;

    const asisById = new Map(asis.tables.map((t) => [t.tableId, t]));
    const used = [src.tableId, ...(src.joins ?? []).map((j) => j.tableId)].filter(Boolean);
    const usedTables = used.map((id) => asisById.get(id)).filter(Boolean);

    function addTable(id) {
        if (!id) return;
        updateSource((s) => (s.tableId ? { ...s, joins: [...(s.joins ?? []), { tableId: id, type: 'LEFT', on: '' }] } : { ...s, tableId: id }));
    }
    function removeBase() {
        updateSource((s) => {
            const [first, ...rest] = s.joins ?? [];
            return { ...s, tableId: first?.tableId ?? '', joins: rest };
        });
    }
    function fillSameNames() {
        const r = autoFill(table, src, asis);
        if (r.count === 0) { setNotice('이름이 같아 새로 채울 컬럼이 없습니다.'); return; }
        updateSource((s) => ({ ...s, columns: r.columns }));
        setNotice(`이름이 같은 컬럼 ${r.count}개를 채웠습니다.`);
    }
    const addUnion = () => {
        updateSources((list) => [...list, emptySource()]);
        onUi((u) => ({ ...u, srcIndex: sources.length }));
    };
    const removeUnion = () => {
        updateSources((list) => list.filter((_, i) => i !== latest.current.srcIndex));
        onUi((u) => ({ ...u, srcIndex: 0 }));
    };
    const pickTable = (t) => onUi({ tableId: t.tableId, columnId: t.columns[0]?.columnId, srcIndex: 0 });
    function pickColumn(id) {
        onUi((u) => ({ ...u, tableId: table.tableId, columnId: id }));
        requestAnimationFrame(() => ruleRef.current?.focus());
    }
    function moveColumn(step) {
        const index = table.columns.findIndex((c) => c.columnId === column.columnId);
        const next = table.columns[index + step];
        if (next) pickColumn(next.columnId);
    }

    const rule = src.columns?.[column?.columnId] ?? '';
    const result = compiled?.cols.get(column?.columnId);
    const groupWarnings = compiled?.warnings?.filter((w) => w.startsWith(`${column?.columnNm} : `) && w.includes('GROUP BY')) ?? [];
    const grouped = (src.groupBy ?? '').trim() !== '' || (src.having ?? '').trim() !== '';

    return (
        <div className="mw-work">
            {/* ───────── TOBE 테이블 ───────── */}
            <div className="card mw-panel">
                <div className="mw-panel-head"><span><span className="mig-tag TOBE">TOBE</span> 테이블</span></div>
                <div className="mw-tlist">
                    {tobe.tables.map((t) => {
                        const s = stats.get(t.tableId);
                        return (
                            <button key={t.tableId} type="button" className={"mw-titem" + (t.tableId === table.tableId ? " on" : "")} onClick={() => pickTable(t)}>
                                <b title={t.tableLgcNm}>{t.tableNm}</b>
                                <span className={"mw-count" + (s.errors || s.missing.length ? " bad" : s.done === s.total ? " full" : s.done ? " part" : "")}
                                      title={s.errors ? `규칙 오류 ${s.errors}건` : s.missing.length ? `필수 컬럼 ${s.missing.map((c) => c.columnNm).join(', ')} 에 규칙이 없습니다` : '규칙을 적은 컬럼 수'}>
                                    {s.errors || s.missing.length ? '! ' : ''}{s.done}/{s.total}
                                </span>
                            </button>
                        );
                    })}
                </div>
                <div className="mw-hint">① 채울 TOBE 테이블을 고릅니다.</div>
            </div>

            {/* ───────── 원본 · 컬럼 규칙 ───────── */}
            <div className="card mw-center">
                {sources.length > 1 && (
                    <div className="mw-union">
                        {sources.map((_, i) => (
                            <button key={i} type="button" className={i === srcIndex ? 'on' : ''} onClick={() => onUi((u) => ({ ...u, srcIndex: i }))}>원본 {i + 1}</button>
                        ))}
                        <span>원본 여러 개는 UNION ALL 로 합쳐서 {table.tableNm} 에 넣습니다.</span>
                    </div>
                )}
                <div className="mw-srcbar">
                    <b>② {table.tableNm} 에 쓸 ASIS 테이블</b>
                    {src.tableId && (
                        <span className="mw-src">
                            <code>{asisById.get(src.tableId)?.tableNm ?? '(이 커밋에 없는 테이블)'}</code><small>기준</small>
                            <button type="button" title="빼기" onClick={removeBase}>×</button>
                        </span>
                    )}
                    {(src.joins ?? []).map((j, k) => (
                        <span key={j.tableId} className="mw-src mw-src-join">
                            <select value={j.type} onChange={(e) => setJoin(k, { type: e.target.value })} title="LEFT: 짝이 없어도 기준 행은 옮깁니다 / INNER: 짝이 있는 행만">
                                <option value="LEFT">LEFT</option>
                                <option value="INNER">INNER</option>
                            </select>
                            <code>{asisById.get(j.tableId)?.tableNm ?? '?'}</code><small>ON</small>
                            <input
                                value={j.on ?? ''} placeholder="연결 조건  예) A.userId = B.userId" spellCheck={false}
                                onFocus={track((v) => setJoin(k, { on: v }))} onChange={(e) => setJoin(k, { on: e.target.value })}
                            />
                            <button type="button" title="빼기" onClick={() => updateSource((s) => ({ ...s, joins: s.joins.filter((_, n) => n !== k) }))}>×</button>
                            {compiled?.onList?.[k] && !compiled.onList[k].ok && <em className="mw-err">{compiled.onList[k].error}</em>}
                        </span>
                    ))}
                    <select className="mw-add" value="" onChange={(e) => addTable(e.target.value)}>
                        <option value="">+ 테이블 추가</option>
                        {asis.tables.filter((t) => !used.includes(t.tableId)).map((t) => <option key={t.tableId} value={t.tableId}>{t.tableNm}{t.tableLgcNm ? ` (${t.tableLgcNm})` : ''}</option>)}
                    </select>
                </div>

                <div className="mw-cond">
                    <span>조건(WHERE)</span>
                    <input value={src.filter ?? ''} placeholder="비우면 전체. 예) A.useYn = 'Y'" spellCheck={false} onFocus={track(field('filter'))} onChange={(e) => field('filter')(e.target.value)} />
                    <button type="button" className="mw-btn" onClick={fillSameNames} disabled={!src.tableId} title="규칙이 비어 있는 컬럼 중 ASIS 에 같은 이름이 있으면 채웁니다">이름 같은 컬럼 채우기</button>
                    <button type="button" className="mw-btn" onClick={() => setAdvanced(!advanced)}>{advanced ? '▾' : '▸'} 고급{grouped || src.distinct || src.seqOrder || sources.length > 1 ? ' •' : ''}</button>
                </div>
                {compiled?.where && !compiled.where.ok && <div className="mw-err mw-pad">조건 : {compiled.where.error}</div>}
                {notice && <div className="mw-pad mw-note">{notice}</div>}

                {advanced && (
                    <div className="mw-adv">
                        <label><span>그룹 (GROUP BY)</span><input value={src.groupBy ?? ''} placeholder="예) A.userId   (SUM · COUNT 같은 집계 함수와 함께)" onFocus={track(field('groupBy'))} onChange={(e) => field('groupBy')(e.target.value)} /></label>
                        {compiled?.groupBy?.filter((g) => !g.ok).map((g) => <div key={g.text} className="mw-err">{g.text} : {g.error}</div>)}
                        <label><span>그룹 조건 (HAVING)</span><input value={src.having ?? ''} placeholder="예) COUNT() >= 2" onFocus={track(field('having'))} onChange={(e) => field('having')(e.target.value)} /></label>
                        {compiled?.having && !compiled.having.ok && <div className="mw-err">{compiled.having.error}</div>}
                        <label><span>번호 순서 (SEQ)</span><input value={src.seqOrder ?? ''} placeholder="SEQ() 번호를 매기는 순서. 예) A.regDt DESC, A.userId" onFocus={track(field('seqOrder'))} onChange={(e) => field('seqOrder')(e.target.value)} /></label>
                        {compiled?.errors?.filter((e) => e.startsWith('번호 순서')).map((e) => <div key={e} className="mw-err">{e}</div>)}
                        <div className="mw-adv-row">
                            <label className="check"><input type="checkbox" checked={!!src.distinct} onChange={(e) => field('distinct')(e.target.checked)} /> 중복 행 제거 (DISTINCT)</label>
                            <button type="button" className="mw-btn" onClick={addUnion}>+ 원본 추가 (여러 테이블 합치기)</button>
                            {sources.length > 1 && <button type="button" className="mw-btn" onClick={removeUnion}>원본 {srcIndex + 1} 삭제</button>}
                        </div>
                    </div>
                )}

                <table className="mw-cols">
                    <thead><tr><th>TOBE 컬럼</th><th>넣을 값 (규칙)</th></tr></thead>
                    <tbody>
                        {table.columns.map((c) => {
                            const text = (src.columns?.[c.columnId] ?? '').trim();
                            const r = compiled?.cols.get(c.columnId);
                            const need = !text && isRequired(c);
                            return (
                                <tr key={c.columnId} className={c.columnId === column?.columnId ? 'on' : ''} onClick={() => pickColumn(c.columnId)}>
                                    <td>
                                        <div className="mw-cname">{c.columnNm}</div>
                                        <div className="mw-ctype">{typeLabel(c)} {flags(c)}{c.columnLgcNm ? ` · ${c.columnLgcNm}` : ''}</div>
                                    </td>
                                    <td>
                                        {text
                                            ? <div className="mw-rule">{text}</div>
                                            : <div className={"mw-rule none" + (need ? " need" : "")}>{need ? '규칙이 필요합니다 (필수 컬럼)' : '눌러서 규칙 넣기'}</div>}
                                        {text && r?.error && <div className="mw-err">{r.error}</div>}
                                        {text && !r?.error && r?.hint && <div className="mw-warn">{r.hint}</div>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>

                {/* ───────── 규칙 입력 (화면 아래에 붙는다) ───────── */}
                {column && (
                    <div className="mw-editor">
                        <div className="mw-editor-head">
                            <span className="mig-tag TOBE">{table.tableNm}.{column.columnNm}</span> <b>에 넣을 값</b>
                            <small>{typeLabel(column)} {flags(column)}</small>
                            <span className="mw-editor-nav">
                                <button type="button" className="mw-btn" onClick={() => moveColumn(-1)} title="이전 컬럼">↑</button>
                                <button type="button" className="mw-btn" onClick={() => moveColumn(1)} title="다음 컬럼 (Ctrl+Enter)">↓</button>
                            </span>
                        </div>
                        <div className="mw-tools" onMouseDown={keepFocus}>
                            <button type="button" className="mw-btn" onClick={() => insert(' + ')}>+ 이어 붙이기</button>
                            <button type="button" className="mw-btn" onClick={() => insert("''", 1)}>'글자'</button>
                            <button type="button" className="mw-btn" onClick={() => insert(`SWITCH\n  CASE ${usedTables[0] ? refText(usedTables[0].tableNm, usedTables[0].columns[0]?.columnNm ?? '컬럼') : 'A.컬럼'} = 1 THEN '값1'\n  CASE ${usedTables[0] ? refText(usedTables[0].tableNm, usedTables[0].columns[0]?.columnNm ?? '컬럼') : 'A.컬럼'} = 2 THEN '값2'\n  DEFAULT '그 외'\nEND`)}>SWITCH 분기 넣기</button>
                            <button type="button" className="mw-btn" onClick={() => insert('SUBSTR(, 1, 3)', 7)}>자르기</button>
                            <button type="button" className="mw-btn" onClick={() => insert("LPAD(, 5, '0')", 9)}>자릿수 맞춤</button>
                            <button type="button" className="mw-btn" onClick={() => insert('NOW()')}>현재 일시</button>
                            <button type="button" className="mw-btn" onClick={() => { setRule(''); ruleRef.current?.focus(); }}>비우기</button>
                            <button type="button" className={"mw-btn" + (help ? " on" : "")} onClick={() => setHelp(!help)}>함수 도움말</button>
                        </div>
                        {help && (
                            <div className="mw-help">
                                <p>컬럼은 <code>테이블.컬럼</code>, 글자는 <code>'작은따옴표'</code> 로 씁니다. <code>+</code> 는 한쪽이 글자면 이어 붙이고 둘 다 숫자면 더합니다. 분기는 <code>SWITCH CASE 조건 THEN 값 … DEFAULT 값 END</code> (<code>CASE WHEN … END</code> 도 됩니다).</p>
                                {GROUPS.map((g) => (
                                    <div key={g}>
                                        <h4>{g}</h4>
                                        {FUNCTION_DOCS.filter((f) => f.group === g).map((f) => (
                                            <button key={f.name} type="button" className="mw-fn" onMouseDown={keepFocus} onClick={() => insert(`${f.name}()`, 1)} title="누르면 커서 위치에 넣습니다">
                                                <code>{f.sig}</code><span>{f.desc}</span><em>{f.example}</em>
                                            </button>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        )}
                        <textarea
                            ref={ruleRef} value={rule} spellCheck={false}
                            rows={Math.min(10, Math.max(3, rule.split(/\n/).length))}
                            placeholder={"여기에 규칙을 적습니다. 오른쪽 ASIS 컬럼을 누르면 커서 위치에 들어갑니다.\n예) 'ID00' + A.userId"}
                            onFocus={track(setRule)} onChange={(e) => setRule(e.target.value)}
                            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); moveColumn(1); } }}
                        />
                        <div className="mw-preview">
                            {!src.tableId && <div className="mw-warn">위의 "+ 테이블 추가" 에서 쓸 ASIS 테이블을 먼저 골라 주세요.</div>}
                            {src.tableId && !rule.trim() && <span>규칙이 비어 있으면 이 컬럼은 옮기지 않습니다 (DB 기본값 / NULL).</span>}
                            {rule.trim() && result?.error && <div className="mw-err">{result.error}</div>}
                            {rule.trim() && result && !result.error && result.sql && <><span>생성될 SQL 조각</span><code>{result.sql}</code></>}
                            {rule.trim() && !result?.error && result?.hint && <div className="mw-warn">{result.hint}</div>}
                            {groupWarnings.map((w) => <div key={w} className="mw-warn">{w}</div>)}
                        </div>
                    </div>
                )}
            </div>

            {/* ───────── ASIS 컬럼 ───────── */}
            <div className="card mw-panel">
                <div className="mw-panel-head"><span><span className="mig-tag ASIS">ASIS</span> 컬럼</span></div>
                <div className="mw-alist">
                    {usedTables.length === 0 && <div className="mw-hint">가운데 위에서 ASIS 테이블을 먼저 추가하세요.</div>}
                    {usedTables.map((t) => (
                        <div key={t.tableId} className="mw-atable">
                            <b title={t.tableLgcNm}>{t.tableNm}</b>
                            {t.columns.map((c) => (
                                <button key={c.columnId} type="button" className="mw-acol" onMouseDown={keepFocus} onClick={() => insert(refText(t.tableNm, c.columnNm))} title={c.columnLgcNm || undefined}>
                                    <span>{c.columnNm}{c.pkYn === 'Y' ? ' 🔑' : ''}</span><small>{typeLabel(c)}</small>
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
                <div className="mw-hint">③ 누르면 <code>테이블.컬럼</code> 이 커서 위치에 들어갑니다.</div>
            </div>
        </div>
    );
}
