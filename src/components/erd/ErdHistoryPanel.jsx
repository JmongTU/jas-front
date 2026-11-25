import { useMemo, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import { layoutCommits } from "@/js/erd/graph.js";

const ROW_H = 46;     // 커밋 한 줄의 높이 (그래프 선이 줄과 줄 사이에서 끊기지 않도록 고정)
const LANE_W = 16;    // 세로 줄(레인) 간격
const LANE_PAD = 12;

/**
 * 저장 이력 패널 : 브랜치 목록 + 커밋 그래프 + 선택한 커밋에 대한 동작
 *   - 브랜치 칩을 누르면 그 브랜치로 전환, × 로 브랜치 삭제 (main 은 삭제 불가)
 *   - 커밋을 누르면 선택 → 아래에서 "이 버전 불러오기" / "여기서 브랜치 만들기" / "현재 브랜치에 머지"
 */
export default function ErdHistoryPanel({
    branches, commits, loading, busy,
    currentBranchId, currentHeadId,
    onClose, onSwitchBranch, onDeleteBranch, onRestore, onCreateBranch, onMerge, onCompare, onCompareParent,
}) {
    const [selectedId, setSelectedId] = useState(null);
    const [naming, setNaming] = useState(false);
    const [comparingId, setComparingId] = useState(null);   // "다른 커밋과 비교" 로 기준을 잡아 둔 커밋 : 다음에 누르는 커밋과 비교한다
    const [branchName, setBranchName] = useState('');

    const { rows, laneCount } = useMemo(() => layoutCommits(commits), [commits]);
    const width = LANE_PAD * 2 + (laneCount - 1) * LANE_W;
    const x = (lane) => LANE_PAD + lane * LANE_W;
    const mid = ROW_H / 2;

    // 커밋마다 "이 커밋이 끝인 브랜치" 이름표
    const headsByCommit = useMemo(() => {
        const map = new Map();
        branches.forEach((b) => {
            if (!b.headCommitId) return;
            map.set(b.headCommitId, [...(map.get(b.headCommitId) ?? []), b]);
        });
        return map;
    }, [branches]);

    const selected = commits.find((c) => c.historyId === selectedId) ?? null;

    const comparing = commits.find((c) => c.historyId === comparingId) ?? null;

    const select = (commit) => {
        // 비교 대상을 고르는 중이면 이 커밋과 기준 커밋을 비교한다
        if (comparing && commit.historyId !== comparing.historyId) {
            onCompare(comparing, commit);
            setComparingId(null);
            return;
        }
        setSelectedId(commit.historyId);
        setNaming(false);
        setBranchName('');
    };

    const submitBranch = () => {
        if (!selected) return;
        onCreateBranch(selected, branchName.trim(), () => {
            setNaming(false);
            setBranchName('');
        });
    };

    return (
        <aside className="erd-history">
            <div className="erd-history-head">
                <strong>저장 이력</strong>
                <button type="button" className="erd-col-del" title="닫기" onClick={onClose}>×</button>
            </div>

            {/* 브랜치 : 누르면 전환 */}
            <div className="erd-branches">
                {branches.map((b) => {
                    const isCurrent = b.branchId === currentBranchId;
                    return (
                        <span key={b.branchId} className={"erd-branch-chip" + (isCurrent ? " current" : "")}>
                            <button
                                type="button"
                                disabled={busy}
                                title={isCurrent ? "지금 작업 중인 브랜치" : `${b.branchNm} 브랜치로 전환`}
                                onClick={() => !isCurrent && onSwitchBranch(b)}
                            >⎇ {b.branchNm}</button>
                            {b.mainYn !== 'Y' && (
                                <button type="button" className="erd-branch-del" disabled={busy} title="브랜치 삭제 (커밋은 남습니다)" onClick={() => onDeleteBranch(b)}>×</button>
                            )}
                        </span>
                    );
                })}
            </div>
            <p className="erd-history-guide">
                커밋을 선택하면 그 버전을 화면에 불러오거나, 그 위치에서 새 브랜치를 만들 수 있습니다. 불러온 내용은 저장해야 기록됩니다.
            </p>

            <div className="erd-history-list">
                {loading && rows.length === 0 && <p className="erd-history-empty">불러오는 중입니다…</p>}
                {!loading && rows.length === 0 && <p className="erd-history-empty">저장 이력이 없습니다.</p>}

                {rows.map((row) => {
                    const { commit } = row;
                    const heads = headsByCommit.get(commit.historyId) ?? [];
                    const isHead = commit.historyId === currentHeadId;
                    const isMerge = !!commit.mergeParentId;
                    return (
                        <div
                            key={commit.historyId}
                            className={"erd-commit" + (commit.historyId === selectedId ? " selected" : "") + (commit.historyId === comparingId ? " comparing" : "")}
                            style={{ height: ROW_H }}
                            onClick={() => select(commit)}
                        >
                            <svg className="erd-commit-graph" width={width} height={ROW_H}>
                                {row.passThrough.map((p) => (
                                    <line key={`p${p.lane}`} x1={x(p.lane)} y1={0} x2={x(p.lane)} y2={ROW_H} stroke={p.color} strokeWidth="2" />
                                ))}
                                {row.incoming.map((inc) => (
                                    <path
                                        key={`i${inc.from}`}
                                        d={`M ${x(inc.from)} 0 C ${x(inc.from)} ${mid} ${x(row.col)} 0 ${x(row.col)} ${mid}`}
                                        stroke={inc.color} strokeWidth="2" fill="none"
                                    />
                                ))}
                                {row.outgoing.map((out, i) => (
                                    <path
                                        key={`o${i}`}
                                        d={`M ${x(row.col)} ${mid} C ${x(row.col)} ${ROW_H} ${x(out.to)} ${mid} ${x(out.to)} ${ROW_H}`}
                                        stroke={out.color} strokeWidth="2" fill="none"
                                    />
                                ))}
                                {isHead && <circle cx={x(row.col)} cy={mid} r="9" fill="none" stroke={row.color} strokeWidth="1.5" opacity="0.5" />}
                                <circle
                                    cx={x(row.col)} cy={mid} r="5"
                                    fill={isMerge ? "#fff" : row.color} stroke={row.color} strokeWidth="2"
                                />
                            </svg>

                            <div className="erd-commit-text">
                                <div className="erd-commit-title">
                                    {heads.map((b) => (
                                        <span key={b.branchId} className={"erd-commit-tag" + (b.branchId === currentBranchId ? " current" : "")}>{b.branchNm}</span>
                                    ))}
                                    <span className="erd-commit-memo">
                                        {commit.memo || <em>v{commit.version}</em>}
                                    </span>
                                </div>
                                <div className="erd-commit-meta">
                                    v{commit.version} · {commit.creatrNm || commit.creatrId || '-'} · {commit.crtDt} · 테이블 {commit.tableCnt} · 관계 {commit.relationCnt}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {comparing && (
                <div className="erd-history-actions erd-history-comparing">
                    <div className="erd-history-sel"><b>v{comparing.version}</b> {comparing.memo || ''} 와 비교할 다른 커밋을 목록에서 눌러 주세요.</div>
                    <div className="erd-history-row">
                        <Button className="erd-btn" onClick={() => setComparingId(null)}>비교 취소</Button>
                    </div>
                </div>
            )}

            {selected && !comparing && (
                <div className="erd-history-actions">
                    <div className="erd-history-sel">
                        <b>v{selected.version}</b> {selected.memo || ''}
                    </div>
                    {naming ? (
                        <div className="erd-history-row">
                            <input
                                className="erd-in"
                                value={branchName}
                                maxLength={50}
                                placeholder="새 브랜치 이름"
                                autoFocus
                                onChange={(e) => setBranchName(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitBranch();
                                }}
                            />
                            <Button className="erd-btn erd-btn-save" disabled={busy || !branchName.trim()} onClick={submitBranch}>만들기</Button>
                            <Button className="erd-btn" onClick={() => setNaming(false)}>취소</Button>
                        </div>
                    ) : (
                        <div className="erd-history-row">
                            <Button
                                className="erd-btn"
                                disabled={busy || selected.historyId === currentHeadId}
                                title={selected.historyId === currentHeadId ? "지금 브랜치의 마지막 커밋입니다" : "이 버전의 내용을 화면에 올립니다 (저장해야 기록)"}
                                onClick={() => onRestore(selected)}
                            >이 버전 불러오기</Button>
                            <Button className="erd-btn" disabled={busy} onClick={() => setNaming(true)}>여기서 브랜치 만들기</Button>
                            <Button
                                className="erd-btn"
                                disabled={busy || !selected.parentId}
                                title={selected.parentId ? "이 커밋이 이전 커밋에서 무엇을 바꿨는지 봅니다" : "첫 커밋이라 이전 커밋이 없습니다"}
                                onClick={() => onCompareParent(selected)}
                            >이전 커밋과 비교</Button>
                            <Button
                                className="erd-btn"
                                disabled={busy}
                                title="목록에서 다른 커밋을 골라 두 커밋의 차이를 봅니다"
                                onClick={() => setComparingId(selected.historyId)}
                            >다른 커밋과 비교</Button>
                            <Button
                                className="erd-btn"
                                disabled={busy || selected.historyId === currentHeadId}
                                title={selected.historyId === currentHeadId ? "지금 브랜치의 마지막 커밋입니다" : "이 커밋의 변경을 지금 브랜치에 합칩니다"}
                                onClick={() => onMerge(selected)}
                            >현재 브랜치에 머지</Button>
                        </div>
                    )}
                </div>
            )}
        </aside>
    );
}
