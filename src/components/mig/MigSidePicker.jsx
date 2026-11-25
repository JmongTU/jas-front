import { useEffect, useMemo, useRef, useState } from "react";
import apiCall from "@/js/api-call.js";

// 브랜치의 커밋 이력 : HEAD 에서 부모를 따라 거슬러 올라간 목록 (최신 → 과거)
function chainOf(branch, commits) {
    if (!branch) return [];
    const byId = new Map(commits.map((c) => [c.historyId, c]));
    const list = [];
    const seen = new Set();
    let cur = byId.get(branch.headCommitId);
    while (cur && !seen.has(cur.historyId)) {
        seen.add(cur.historyId);
        list.push(cur);
        cur = byId.get(cur.parentId);
    }
    return list;
}

/**
 * ① ASIS / TOBE 한쪽 : 프로젝트 → 브랜치 → 커밋 내역에서 고른다
 *   value = { projectId, branchId, commitId, snapshot, label }   (snapshot : 고른 커밋의 내용, 아직 못 읽었으면 null)
 */
export default function MigSidePicker({ side, desc, projects, value, onChange }) {
    const [history, setHistory] = useState({ branches: [], commits: [] });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const historyReq = useRef(0);
    const detailReq = useRef(0);
    const latest = useRef(value);
    latest.current = value;

    const { projectId, branchId, commitId, snapshot } = value;

    // 프로젝트를 고르면 그 프로젝트의 커밋 내역을 읽는다. 전에 고른 커밋이 그대로 있으면 유지하고, 아니면 main 의 최신 커밋
    useEffect(() => {
        historyReq.current += 1;
        const req = historyReq.current;
        setHistory({ branches: [], commits: [] });
        setError('');
        if (!projectId) return;
        setLoading(true);
        apiCall.get('/erd/history', { projectId },
            (res) => {
                if (req !== historyReq.current) return;
                const branches = res?.branches ?? [];
                const commits = res?.commits ?? [];
                setHistory({ branches, commits });
                setLoading(false);
                const cur = latest.current;
                const keepBranch = branches.find((b) => b.branchId === cur.branchId);
                if (keepBranch && chainOf(keepBranch, commits).some((c) => c.historyId === cur.commitId)) return;
                const main = branches.find((b) => b.mainYn === 'Y') ?? branches[0];
                onChange({ ...cur, branchId: main?.branchId ?? '', commitId: chainOf(main, commits)[0]?.historyId ?? '', snapshot: null, label: '' });
            },
            (err) => {
                if (req !== historyReq.current) return;
                setLoading(false);
                setError(err?.message || '커밋 내역을 불러오지 못했습니다.');
            },
        );
    }, [projectId]);

    const branch = history.branches.find((b) => b.branchId === branchId);
    const chain = useMemo(() => chainOf(branch, history.commits), [branch, history]);

    // 커밋을 고르면 그 내용(테이블 · 컬럼)을 읽는다
    useEffect(() => {
        detailReq.current += 1;
        const req = detailReq.current;
        if (!projectId || !commitId || snapshot || !chain.some((c) => c.historyId === commitId)) return;
        apiCall.get('/erd/history/detail', { projectId, historyId: commitId },
            (res) => {
                if (req !== detailReq.current) return;
                if (!res?.snapshot?.tables) { setError('커밋의 내용을 불러오지 못했습니다.'); return; }
                const commit = chain.find((c) => c.historyId === commitId);
                const projectNm = projects.find((p) => String(p.projectId) === String(projectId))?.projectNm ?? projectId;
                const current = latest.current;
                if (current.commitId !== commitId) return;
                onChange({ ...current, snapshot: res.snapshot, label: `${projectNm} · ${branch?.branchNm ?? ''} · v${commit?.version}${commit?.memo ? ` ${commit.memo}` : ''}` });
            },
            (err) => { if (req === detailReq.current) setError(err?.message || '커밋의 내용을 불러오지 못했습니다.'); },
        );
    }, [projectId, commitId, snapshot, chain]);

    const pickBranch = (id) => {
        const next = history.branches.find((b) => b.branchId === id);
        onChange({ ...value, branchId: id, commitId: chainOf(next, history.commits)[0]?.historyId ?? '', snapshot: null, label: '' });
    };

    return (
        <div className={"card mw-side " + side}>
            <div className="mw-side-head"><span className={"mig-tag " + side}>{side}</span><small>{desc}</small></div>
            <label>
                <span>프로젝트</span>
                <select className="ddl-select" value={projectId ?? ''} onChange={(e) => onChange({ projectId: e.target.value, branchId: '', commitId: '', snapshot: null, label: '' })}>
                    <option value="">프로젝트 선택</option>
                    {projects.map((p) => <option key={p.projectId} value={p.projectId}>{p.projectNm}</option>)}
                </select>
            </label>
            <label>
                <span>브랜치</span>
                <select className="ddl-select" value={branchId} disabled={history.branches.length === 0} onChange={(e) => pickBranch(e.target.value)}>
                    {history.branches.length === 0 && <option value="">-</option>}
                    {history.branches.map((b) => <option key={b.branchId} value={b.branchId}>{b.branchNm}{b.mainYn === 'Y' ? ' (기본)' : ''}</option>)}
                </select>
            </label>
            <div className="mw-side-label">커밋 내역</div>
            <div className="mw-commits">
                {loading && <div className="mw-empty">불러오는 중입니다…</div>}
                {!loading && projectId && history.commits.length === 0 && !error && <div className="mw-empty">저장된 ERD 이력이 없는 프로젝트입니다.</div>}
                {!projectId && <div className="mw-empty">프로젝트를 선택해 주세요.</div>}
                {chain.map((c) => (
                    <button
                        key={c.historyId} type="button" className={"mw-commit" + (c.historyId === commitId ? " on" : "")}
                        onClick={() => c.historyId !== commitId && onChange({ ...value, commitId: c.historyId, snapshot: null, label: '' })}
                    >
                        <i />
                        <span><span><b>v{c.version}</b> {c.memo || '(메모 없음)'}</span><small>{c.crtDt ?? ''} · {c.creatrNm || c.creatrId || '-'} · 테이블 {c.tableCnt}</small></span>
                    </button>
                ))}
            </div>
            {error && <div className="ddl-error">{error}</div>}
            <div className="mw-tables">
                {snapshot
                    ? <>이 커밋의 테이블 {snapshot.tables.length}개<br />{snapshot.tables.map((t) => <code key={t.tableId}>{t.tableNm}</code>)}</>
                    : commitId ? '커밋 내용을 불러오는 중입니다…' : ''}
            </div>
        </div>
    );
}
