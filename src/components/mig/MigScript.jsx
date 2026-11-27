import { useMemo, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import { DDL_DIALECTS, sqlErrorComment } from "@/js/ddl/generate.js";
import { downloadBlob, fileStamp } from "@/js/ddl/definitionExcel.js";
import { buildScript } from "@/js/mig/project.js";

/**
 * ③ 이관 SQL : 규칙으로 만든 INSERT … SELECT 를 보여 주고 복사 / 내려받는다. JAS 는 실행하지 않는다.
 *   스키마 : ASIS 와 TOBE 의 테이블 이름이 같거나 서로 다른 스키마에 있으면 지정한다
 */
export default function MigScript({ asis, tobe, rules, onRules, meta, fileTag, onBack }) {
    const [dialect, setDialect] = useState(tobe.dbmsCd);
    const [transaction, setTransaction] = useState(true);
    const [copied, setCopied] = useState(false);

    // 타입 · 길이 값이 규칙에 맞지 않으면 SQL 대신 오류 주석과 경고만 보여 준다 (generate.js typeText)
    const result = useMemo(() => {
        try {
            return buildScript({ asis, tobe, rules, dialect, transaction, meta });
        } catch (e) {
            return { text: sqlErrorComment(e), warnings: [String(e?.message ?? e)], tableCount: 0, blocked: 0, skipped: [] };
        }
    }, [asis, tobe, rules, dialect, transaction, meta]);

    async function copy() {
        try {
            await navigator.clipboard.writeText(result.text);
        } catch {
            const area = document.querySelector('.mw-script');
            area?.select();
            document.execCommand('copy');
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    }
    const download = () => downloadBlob(new Blob([result.text], { type: 'text/plain;charset=utf-8' }), `migration_${fileTag}_${fileStamp()}.sql`);

    return (
        <div>
            <div className="ddl-options">
                <label>
                    DB
                    <select className="ddl-select" value={dialect} onChange={(e) => setDialect(e.target.value)}>
                        {DDL_DIALECTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                </label>
                <label>
                    ASIS 스키마
                    <input className="mw-schema" value={rules.asisSchema} placeholder="없으면 비움" onChange={(e) => onRules((prev) => ({ ...prev, asisSchema: e.target.value }))} />
                </label>
                <label>
                    TOBE 스키마
                    <input className="mw-schema" value={rules.tobeSchema} placeholder="없으면 비움" onChange={(e) => onRules((prev) => ({ ...prev, tobeSchema: e.target.value }))} />
                </label>
                <label className="check"><input type="checkbox" checked={transaction} onChange={(e) => setTransaction(e.target.checked)} /> 트랜잭션으로 감싸기</label>
            </div>

            <div className="ddl-summary">
                <span className="ddl-chip">이관 테이블 {result.tableCount}</span>
                {result.blocked > 0 && <span className="ddl-chip danger">문제가 있어 주석 처리 {result.blocked}</span>}
                {result.skipped.length > 0 && <span className="ddl-chip muted">규칙 없는 테이블 {result.skipped.length}</span>}
                {result.warnings.length > 0 && <span className="ddl-chip warn">경고 {result.warnings.length}</span>}
            </div>
            {result.warnings.length > 0 && <ul className="mw-warnings">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

            <textarea className="mw-script" readOnly spellCheck={false} value={result.text} />

            <div className="mw-foot">
                <span className="mw-note">JAS 는 이 SQL 을 실행하지 않습니다. DBA 가 확인한 뒤 직접 실행하세요.</span>
                <Button variant="reset" onClick={onBack}>← 규칙으로</Button>
                <Button variant="reset" onClick={copy}>{copied ? '복사했습니다' : '복사'}</Button>
                <Button variant="search" validate={['R']} disabled={result.tableCount === 0} onClick={download}>⬇ .sql 다운로드</Button>
            </div>
        </div>
    );
}
