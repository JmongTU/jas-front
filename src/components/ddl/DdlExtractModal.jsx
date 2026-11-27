import { useMemo, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import { generateDdl, DDL_DIALECTS, sqlErrorComment } from "@/js/ddl/generate.js";
import { downloadBlob, fileStamp } from "@/js/ddl/definitionExcel.js";

/**
 * DDL 추출 : 지금 보고 있는 ERD(브랜치)를 CREATE TABLE / COMMENT / FOREIGN KEY 스크립트로 만들어 보여 준다
 *   - DB 종류(PostgreSQL / MySQL), 내보낼 범위(전체 / 주제 영역), DROP · 코멘트 · FK 포함 여부를 고른다
 *   - 미리보기를 확인한 뒤 복사하거나 .sql 파일로 내려받는다
 */
export default function DdlExtractModal({ graph, projectNm, branchNm, onClose }) {
    const erdDialect = String(graph.dbmsCd ?? 'POSTGRESQL').toUpperCase() === 'MYSQL' ? 'MYSQL' : 'POSTGRESQL';

    const [dialect, setDialect] = useState(erdDialect);
    const [scope, setScope] = useState('ALL');          // 'ALL' | 주제 영역 id | '__NONE__'
    const [includeDrop, setIncludeDrop] = useState(false);
    const [includeComments, setIncludeComments] = useState(true);
    const [includeForeignKeys, setIncludeForeignKeys] = useState(true);
    const [copied, setCopied] = useState(false);

    const subjects = graph.subjects ?? [];

    const tableIds = useMemo(() => {
        if (scope === 'ALL') return null;
        return new Set((graph.tables ?? [])
            .filter((t) => (scope === '__NONE__' ? !t.subjectId : t.subjectId === scope))
            .map((t) => t.tableId));
    }, [graph, scope]);

    // 타입 · 길이 값이 규칙에 맞지 않으면 SQL 대신 오류 주석만 보여 준다 (generate.js typeText)
    const ddl = useMemo(
        () => {
            try {
                return generateDdl(graph, { dialect, tableIds, includeDrop, includeComments, includeForeignKeys });
            } catch (e) {
                return sqlErrorComment(e);
            }
        },
        [graph, dialect, tableIds, includeDrop, includeComments, includeForeignKeys],
    );
    const tableCount = tableIds ? tableIds.size : (graph.tables ?? []).length;

    async function copy() {
        try {
            await navigator.clipboard.writeText(ddl);
        } catch {
            // 클립보드 권한이 없으면 미리보기 영역을 선택해서 복사하도록 한다
            const area = document.querySelector('.ddl-modal textarea');
            area?.select();
            document.execCommand('copy');
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    }

    function download() {
        const name = `DDL_${String(projectNm || 'project').replace(/\s+/g, '_')}_${String(branchNm || 'main').replace(/\s+/g, '_')}_${fileStamp()}.sql`;
        downloadBlob(new Blob([ddl], { type: 'text/plain;charset=utf-8' }), name);
    }

    return (
        <div className="ddl-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="ddl-modal" role="dialog" aria-label="DDL 추출">
                <div className="ddl-modal-head">
                    <h2>DDL 추출</h2>
                    <button type="button" className="ddl-modal-x" title="닫기" onClick={onClose}>×</button>
                </div>

                <div className="ddl-modal-body">
                    <div className="ddl-options">
                        <label>
                            DB
                            <select className="ddl-select" value={dialect} onChange={(e) => setDialect(e.target.value)}>
                                {DDL_DIALECTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                            </select>
                        </label>
                        <label>
                            범위
                            <select className="ddl-select" value={scope} onChange={(e) => setScope(e.target.value)}>
                                <option value="ALL">전체 테이블</option>
                                {subjects.map((s) => <option key={s.subjectId} value={s.subjectId}>{s.subjectNm}</option>)}
                                <option value="__NONE__">(주제 영역 없음)</option>
                            </select>
                        </label>
                        <label className="check"><input type="checkbox" checked={includeDrop} onChange={(e) => setIncludeDrop(e.target.checked)} /> DROP TABLE 포함</label>
                        <label className="check"><input type="checkbox" checked={includeComments} onChange={(e) => setIncludeComments(e.target.checked)} /> 논리명을 코멘트로</label>
                        <label className="check"><input type="checkbox" checked={includeForeignKeys} onChange={(e) => setIncludeForeignKeys(e.target.checked)} /> FK 포함</label>
                    </div>

                    {dialect !== erdDialect && (
                        <p className="ddl-modal-note">이 ERD 는 {erdDialect === 'MYSQL' ? 'MySQL' : 'PostgreSQL'} 기준이라, 선택한 DB 에 맞게 대표 타입만 바꿔서 내보냅니다. 실행하기 전에 타입을 확인해 주세요.</p>
                    )}

                    {tableCount === 0
                        ? <div className="ddl-empty">내보낼 테이블이 없습니다.</div>
                        : <textarea className="ddl-preview" readOnly value={ddl} spellCheck={false} />}
                </div>

                <div className="ddl-modal-foot">
                    <span className="ddl-modal-info">테이블 {tableCount}개</span>
                    <Button variant="reset" disabled={tableCount === 0} onClick={copy}>{copied ? '복사됨 ✓' : '복사'}</Button>
                    <Button variant="search" disabled={tableCount === 0} onClick={download}>⬇ .sql 다운로드</Button>
                    <Button variant="reset" onClick={onClose}>닫기</Button>
                </div>
            </div>
        </div>
    );
}
