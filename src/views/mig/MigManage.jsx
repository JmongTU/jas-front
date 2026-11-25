import { useMemo, useState } from "react";
import "@/css/ddl.css";
import "@/css/mig.css";
import storeProject from "@/js/store/store-project.js";
import { Button } from "@/components/InputForm.jsx";
import MigSidePicker from "@/components/mig/MigSidePicker.jsx";
import MigWorkbench from "@/components/mig/MigWorkbench.jsx";
import MigScript from "@/components/mig/MigScript.jsx";
import { EMPTY_RULES, toSnapshot } from "@/js/mig/project.js";

const STEPS = [
    { key: 'pick', label: 'ASIS · TOBE 선택' },
    { key: 'work', label: '테이블 · 컬럼 규칙' },
    { key: 'sql', label: '이관 SQL' },
];

const emptySide = (projectId) => ({ projectId: projectId == null ? '' : String(projectId), branchId: '', commitId: '', snapshot: null, label: '' });

/**
 * 데이터 마이그레이션
 *   1 ASIS · TOBE 선택 : 양쪽 모두 프로젝트 → 브랜치 → 커밋 내역에서 고른다 (서로 다른 프로젝트여도 된다)
 *   2 테이블 · 컬럼 규칙 : TOBE 컬럼마다 넣을 값을 ASIS 컬럼으로 적는다.  예) 'ID00' + A.userId,  SWITCH CASE A.pwd = 1 THEN … END
 *   3 이관 SQL : 규칙으로 INSERT … SELECT 를 만든다
 *   JAS 는 SQL 을 실행하지 않는다. 적은 규칙은 저장하지 않는다 (화면을 벗어나거나 새로고침하면 사라진다).
 */
export default function MigManage() {
    const projects = storeProject.useProjectList();
    const selectedProjectId = storeProject.useSelectedProjectId();

    const [step, setStep] = useState('pick');
    const [pick, setPick] = useState(() => ({ ASIS: emptySide(selectedProjectId), TOBE: emptySide(selectedProjectId) }));
    const [work, setWork] = useState(null);          // { asis, tobe, asisProjectId, tobeProjectId, asisKey, tobeKey, asisLabel, tobeLabel }
    const [rules, setRules] = useState(EMPTY_RULES);
    const [ui, setUi] = useState({ tableId: null, columnId: null, srcIndex: 0 });

    const { ASIS, TOBE } = pick;
    const ready = !!ASIS.snapshot && !!TOBE.snapshot;
    // 작업 중인 두 커밋과 선택 화면의 선택이 달라졌는지
    const stale = !!work && (work.asisKey !== `${ASIS.projectId}:${ASIS.commitId}` || work.tobeKey !== `${TOBE.projectId}:${TOBE.commitId}`);
    // 프로젝트까지 바꾸면 적어 둔 규칙은 버린다 (커밋만 바꾸면 이어서 쓴다)
    const otherPair = !!work && (work.asisProjectId !== ASIS.projectId || work.tobeProjectId !== TOBE.projectId);

    function start() {
        if (!ready) return;
        if (work && !stale) { setStep('work'); return; }
        const asis = toSnapshot(ASIS.snapshot);
        const tobe = toSnapshot(TOBE.snapshot);
        if (!work || otherPair) setRules(EMPTY_RULES);
        setWork({
            asis, tobe, asisProjectId: ASIS.projectId, tobeProjectId: TOBE.projectId,
            asisKey: `${ASIS.projectId}:${ASIS.commitId}`, tobeKey: `${TOBE.projectId}:${TOBE.commitId}`,
            asisLabel: ASIS.label, tobeLabel: TOBE.label,
        });
        setUi({ tableId: tobe.tables[0]?.tableId ?? null, columnId: tobe.tables[0]?.columns?.[0]?.columnId ?? null, srcIndex: 0 });
        setStep('work');
    }

    const projectName = (id) => projects.find((p) => String(p.projectId) === String(id))?.projectNm ?? id;
    const fileTag = work ? `${projectName(work.asisProjectId)}_to_${projectName(work.tobeProjectId)}`.replace(/\s+/g, '_') : 'mig';
    const meta = useMemo(() => ({ asisLabel: work?.asisLabel, tobeLabel: work?.tobeLabel }), [work]);

    return (
        <div className="main">
            <div className="content">
                <div className="board-title">
                    <h1>마이그레이션</h1>
                    <p>TOBE 컬럼마다 ASIS 데이터로 넣을 값을 정해 이관 SQL 을 만듭니다. SQL 은 실행하지 않고, DBA 가 확인한 뒤 직접 실행합니다.</p>
                </div>

                <div className="mig-steps">
                    {STEPS.map((s, index) => {
                        const reachable = s.key === 'pick' || (!!work && !stale);
                        return (
                            <button
                                key={s.key} type="button" disabled={!reachable}
                                className={"mig-step" + (step === s.key ? " on" : "") + (STEPS.findIndex((x) => x.key === step) > index ? " done" : "")}
                                onClick={() => reachable && setStep(s.key)}
                            >
                                <b>{index + 1}</b>{s.label}
                            </button>
                        );
                    })}
                </div>

                {/* ① 선택 : 돌아왔을 때 고른 값이 남도록 숨기기만 한다 */}
                <div style={{ display: step === 'pick' ? undefined : 'none' }}>
                    <div className="mw-pick">
                        <MigSidePicker side="ASIS" desc="데이터를 가져올 곳" projects={projects} value={ASIS} onChange={(next) => setPick((prev) => ({ ...prev, ASIS: next }))} />
                        <div className="mw-arrow">→</div>
                        <MigSidePicker side="TOBE" desc="데이터를 넣을 곳" projects={projects} value={TOBE} onChange={(next) => setPick((prev) => ({ ...prev, TOBE: next }))} />
                    </div>
                    <div className="mw-foot">
                        {otherPair && Object.keys(rules.tables).length > 0 && <span className="mw-note">프로젝트를 바꾸면 적은 규칙은 지워집니다.</span>}
                        <Button variant="search" validate={['R']} disabled={!ready} onClick={start}>이 둘로 마이그 시작 →</Button>
                    </div>
                </div>

                {/* ② 규칙 */}
                {step === 'work' && work && (
                    <>
                        <div className="mw-bar">
                            <span className="mig-tag ASIS">ASIS</span> {work.asisLabel}
                            <i>→</i>
                            <span className="mig-tag TOBE">TOBE</span> {work.tobeLabel}
                        </div>
                        <MigWorkbench asis={work.asis} tobe={work.tobe} rules={rules} onRules={setRules} ui={ui} onUi={setUi} />
                        <div className="mw-foot">
                            <Button variant="reset" onClick={() => setStep('pick')}>← 대상 변경</Button>
                            <Button variant="search" validate={['R']} onClick={() => setStep('sql')}>이관 SQL 보기 →</Button>
                        </div>
                    </>
                )}

                {/* ③ SQL */}
                {step === 'sql' && work && (
                    <>
                        <div className="mw-bar">
                            <span className="mig-tag ASIS">ASIS</span> {work.asisLabel}
                            <i>→</i>
                            <span className="mig-tag TOBE">TOBE</span> {work.tobeLabel}
                        </div>
                        <MigScript asis={work.asis} tobe={work.tobe} rules={rules} onRules={setRules} meta={meta} fileTag={fileTag} onBack={() => setStep('work')} />
                    </>
                )}
            </div>
        </div>
    );
}
