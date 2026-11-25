import { useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import StdBadge from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { useStdManager } from "@/components/std/StdEditModals.jsx"
import { Modal } from "@/components/chat/ChatModals.jsx";

/* 유사어 검증 (UID_DST_DIC_003)
   선택한 프로젝트 사전 안에서 이름 · 약어가 비슷한 단어 · 용어 쌍을 찾아 유사도와 유형을 보여 준다.
   표준관리자는 한쪽을 기준으로 동의어 등록(필요하면 다른 쪽 폐기예정)하거나, 별개로 확정(반려)한다.
   처리한 쌍은 다시 후보로 나오지 않는다 */

const STD_SE_OPTIONS = [
    { value: 'WORD', label: '표준단어' },
    { value: 'TERM', label: '표준용어' },
];
const SCORE_OPTIONS = [40, 50, 60, 70, 80].map((n) => ({ value: String(n / 100), label: `${n}% 이상` }));
const TYPE_OPTIONS = [
    { value: 'ABBR_DUP', label: '약어 중복' },
    { value: 'NAME_DUP', label: '명칭 중복' },
    { value: 'SYNONYM', label: '동의어 의심' },
    { value: 'CONTAIN', label: '포함 관계' },
    { value: 'SIMILAR', label: '유사' },
];

function StdCell({ nm, abbr, sttsCd }) {
    return (
        <>
            {nm} {sttsCd && sttsCd !== 'USE' && <StdBadge sttsCd={sttsCd}/>}
            <div className="std-abbr">{abbr}</div>
        </>
    );
}

export default function SimilarVerify() {
    return <ProjectRequired title="유사어 검증"><SimilarVerifyView/></ProjectRequired>;
}

function SimilarVerifyView() {
    const [param, setParam] = useState({ stdSe: 'WORD', minScore: '0.4', type: '', keyword: '' });
    const [totalCnt, setTotalCnt] = useState(0);
    const [synonymPair, setSynonymPair] = useState(null);
    const [rejectPair, setRejectPair] = useState(null);
    const gridRef = useRef(null);
    const isManager = useStdManager();

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        setParam({ stdSe: 'WORD', minScore: '0.4', type: '', keyword: '' });
    }

    function afterProcess() {
        setSynonymPair(null);
        setRejectPair(null);
        gridRef.current.doSearch({ keepPage: true });
    }

    const headers = [
        { title: '항목 A', field: 'nmA', render: (row) => <StdCell nm={row.nmA} abbr={row.abbrA} sttsCd={row.sttsA}/> },
        { title: '항목 B', field: 'nmB', render: (row) => <StdCell nm={row.nmB} abbr={row.abbrB} sttsCd={row.sttsB}/> },
        {
            title: '유사도', field: 'scorePct',
            render: (row) => (
                <span className="std-score">
                    <span className="std-score-bar"><span style={{ width: `${row.scorePct}%` }}/></span>
                    {row.scorePct}%
                    <div className="std-sub">이름 {Math.round(row.nmScore * 100)}% · 약어 {Math.round(row.abbrScore * 100)}%</div>
                </span>
            ),
        },
        { title: '유형', field: 'typeNm', render: (row) => <span className={`std-type ${row.tone}`}>{row.typeNm}</span> },
        ...(isManager ? [{
            title: '처리', field: '_action', className: 'center',
            render: (row) => (
                <span className="std-row-btns">
                    <button type="button" className="chat-btn primary" onClick={(e) => { e.stopPropagation(); setSynonymPair(row); }}>동의어 등록</button>
                    <button type="button" className="chat-btn danger" onClick={(e) => { e.stopPropagation(); setRejectPair(row); }}>반려</button>
                </span>
            ),
        }] : []),
    ];

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>유사어 검증</h1>
                    <p>선택한 프로젝트의 자체 표준에서 이름 · 약어가 비슷한 단어 · 용어 쌍을 찾습니다. 동의어로 등록하거나 별개로 확정(반려)하면 목록에서 빠집니다. 최대 500쌍까지 표시합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam}>
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">구분</label>
                            <Select id="stdSe" options={STD_SE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">유사도</label>
                            <Select id="minScore" options={SCORE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">유형</label>
                            <Select id="type" placeholder="전체 유형" options={TYPE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder="명칭 / 영문약어 입력"/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-left std-sub">
                        조회 결과 {totalCnt}쌍{!isManager && ' · 동의어 등록 · 반려는 표준관리자와 DB관리자만 할 수 있습니다.'}
                    </div>
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 조회</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={headers}
                    apiUrl="/std/similar-pair"
                    param={{ stdSe: param.stdSe, minScore: param.minScore, keyword: param.keyword }}
                    pagination={10}
                    ref={gridRef}
                    rowFilter={(row) => !param.type || row.type === param.type}
                    onLoad={(rows) => setTotalCnt(rows.length)}
                />
            </div>

            {synonymPair && (
                <SynonymModal
                    pair={synonymPair}
                    stdSe={param.stdSe}
                    onClose={() => setSynonymPair(null)}
                    onSaved={afterProcess}
                />
            )}
            {rejectPair && (
                <RejectModal pair={rejectPair} stdSe={param.stdSe} onClose={() => setRejectPair(null)} onSaved={afterProcess}/>
            )}
        </div>
    );
}

/* 반려 : 두 항목을 별개로 확정 (사유는 선택). 반려한 쌍은 다시 후보로 나오지 않는다 */
function RejectModal({ pair, stdSe, onClose, onSaved }) {
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    function save() {
        setSaving(true);
        apiCall.post('/std/similar-pair/reject', { stdSe, stdIdA: pair.idA, stdIdB: pair.idB, rjctRsn: reason }, () => {
            setSaving(false);
            onSaved();
        }, (err) => {
            setSaving(false);
            alert(err?.message || '반려하지 못했습니다.');
        });
    }

    return (
        <Modal
            title="반려 (별개로 확정)"
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn danger" disabled={saving} onClick={save}>{saving ? '처리 중…' : '반려'}</button>
            </>}
        >
            <p className="chat-modal-desc">
                <b>{pair.nmA}</b> (<span className="std-abbr">{pair.abbrA}</span>) 와 <b>{pair.nmB}</b> (<span className="std-abbr">{pair.abbrB}</span>) 를
                서로 다른 {stdSe === 'WORD' ? '단어' : '용어'}로 확정합니다. 이 쌍은 다시 후보로 나오지 않습니다.
            </p>
            <div className="chat-field">
                <label htmlFor="rjct-rsn">반려 사유 (선택)</label>
                <textarea id="rjct-rsn" value={reason} placeholder="예) 의미가 다른 별개 단어" onChange={(e) => setReason(e.target.value)}/>
            </div>
        </Modal>
    );
}

/* 동의어 등록 : 어느 쪽을 기준(표준)으로 둘지 고르고, 다른 쪽을 동의어로. 필요하면 다른 쪽을 폐기예정으로 */
function SynonymModal({ pair, stdSe, onClose, onSaved }) {
    const [base, setBase] = useState('A');
    const [deprecateYn, setDeprecateYn] = useState('Y');
    const [saving, setSaving] = useState(false);

    const std = base === 'A' ? { id: pair.idA, nm: pair.nmA, abbr: pair.abbrA } : { id: pair.idB, nm: pair.nmB, abbr: pair.abbrB };
    const syn = base === 'A' ? { id: pair.idB, nm: pair.nmB, abbr: pair.abbrB } : { id: pair.idA, nm: pair.nmA, abbr: pair.abbrA };

    function save() {
        setSaving(true);
        apiCall.post('/std/similar-pair/synonym', { stdSe, stdId: std.id, synId: syn.id, deprecateYn }, () => {
            setSaving(false);
            onSaved();
        }, (err) => {
            setSaving(false);
            alert(err?.message || '동의어로 등록하지 못했습니다.');
        });
    }

    return (
        <Modal
            title="동의어 등록"
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn primary" disabled={saving} onClick={save}>{saving ? '등록 중…' : '동의어 등록'}</button>
            </>}
        >
            <p className="chat-modal-desc">기준으로 둘 {stdSe === 'WORD' ? '단어' : '용어'}를 고르세요. 다른 쪽은 기준의 동의어로 등록되어 조회 · 검증 때 기준으로 안내됩니다.</p>
            <div className="chat-decision">
                <label><input type="radio" checked={base === 'A'} onChange={() => setBase('A')}/> {pair.nmA} <span className="std-abbr">{pair.abbrA}</span> 기준</label>
                <label><input type="radio" checked={base === 'B'} onChange={() => setBase('B')}/> {pair.nmB} <span className="std-abbr">{pair.abbrB}</span> 기준</label>
            </div>
            <div className="std-term-check">
                <div className="std-sub">
                    <b>{syn.nm}</b> (<span className="std-abbr">{syn.abbr}</span>) → <b>{std.nm}</b> (<span className="std-abbr">{std.abbr}</span>) 의 동의어
                </div>
                <label className="std-check-label">
                    <input type="checkbox" checked={deprecateYn === 'Y'} onChange={(e) => setDeprecateYn(e.target.checked ? 'Y' : 'N')}/>
                    {syn.nm} 를 폐기예정으로 바꾸기{stdSe === 'WORD' && ` (대체 단어 : ${std.nm})`}
                </label>
            </div>
        </Modal>
    );
}
