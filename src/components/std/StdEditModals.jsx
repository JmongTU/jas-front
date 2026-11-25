import { useEffect, useRef, useState } from "react";
import apiCall from "@/js/api-call.js";
import { Modal } from "@/components/chat/ChatModals.jsx";
import { sttsOptions } from "@/components/std/StdBadge.jsx";
import storeCode from "@/js/store/store-code.js";

/* =========================================================
   표준사전 관리 화면의 등록 · 수정 · 엑셀 업로드 팝업 (UID_DST_DIC_001 · 002)
   선택한 프로젝트의 자체 표준만 고치며, 표준관리자에게만 버튼이 보인다 (useStdManager)
   ========================================================= */

// 단어 형태 : 공통코드 WORD_SE (자유 목록, 코드관리에서 추가 · 삭제). 코드가 없으면 기본 4개
const WORD_SE_OPTIONS = ["명사", "접두사", "접미사", "수식어"].map((v) => ({ value: v, label: v }));

/* 지금 값이 선택지에 없으면 (코드에서 뺀 형태로 등록된 단어) 맨 뒤에 붙여 값이 바뀌지 않게 한다 */
function withCurrent(options, value) {
    return !value || options.some((o) => o.value === value) ? options : [...options, { value, label: value }];
}

/** 이 프로젝트의 표준관리자인지 (등록 · 수정 · 삭제 · 업로드 버튼 표시) */
export function useStdManager() {
    const [isManager, setIsManager] = useState(false);
    useEffect(() => {
        apiCall.get("/std/me", {}, (res) => setIsManager(!!res.isManager), () => setIsManager(false));
    }, []);
    return isManager;
}

function onApiError(err) {
    alert(err?.message || "요청 처리 중 오류가 발생했습니다.");
}

function Field({ id, label, required, full, children }) {
    return (
        <div className={"chat-field" + (full ? " full" : "")}>
            <label htmlFor={id}>{label}{required && <span className="req">*</span>}</label>
            {children}
        </div>
    );
}

/* ───────── 도메인 등록 · 수정 ─────────
   데이터 타입은 길이까지 한 칸에 적는다 (VARCHAR(20) · NUMERIC(15,2) · TIMESTAMP). 길이 · 소수는 서버가 나눠 저장한다
   쓰는 용어가 있으면 타입을 바꿨을 때 영향이 크므로 건수를 알려 준다 */
export function DomainFormModal({ domain, onClose, onSaved }) {
    const isNew = !domain?.dmnId;
    const [form, setForm] = useState(() => ({
        dmnId: domain?.dmnId ?? "",
        dmnNm: domain?.dmnNm ?? "",
        dmnAbbr: domain?.dmnAbbr ?? "",
        dataType: domain?.dataType ?? "",
        dmnGroupNm: domain?.dmnGroupNm ?? "",
        dmnDc: domain?.dmnDc ?? "",
    }));
    const [saving, setSaving] = useState(false);
    const termCnt = Number(domain?.termCnt ?? 0);
    const typeChanged = !isNew && form.dataType.replace(/\s/g, "") !== String(domain?.dataType ?? "").replace(/\s/g, "");

    const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

    function save() {
        if (typeChanged && termCnt > 0
            && !confirm(`이 도메인을 쓰는 용어 ${termCnt}건의 데이터 타입도 함께 바뀝니다. 저장할까요?`)) return;
        setSaving(true);
        apiCall.post("/std/domain", form, () => {
            setSaving(false);
            onSaved();
        }, (err) => {
            setSaving(false);
            onApiError(err);
        });
    }

    return (
        <Modal
            title={isNew ? "도메인 등록" : `도메인 수정 · ${domain.dmnNm}`}
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn primary" disabled={saving} onClick={save}>{saving ? "저장 중…" : "저장"}</button>
            </>}
        >
            <p className="chat-modal-desc">
                선택한 프로젝트의 자체 표준에 바로 반영되고 변경 이력이 남습니다. 분류어는 영문 대문자 · 숫자 · _ 만 쓸 수 있고, 도메인명 · 분류어가 프로젝트 안에서 겹치면 저장되지 않습니다.
                {!isNew && termCnt > 0 && <> 이 도메인을 쓰는 용어가 <b>{termCnt}건</b> 있습니다.</>}
            </p>
            <div className="chat-item-grid">
                <Field id="d-nm" label="도메인명" required>
                    <input id="d-nm" value={form.dmnNm} placeholder="예) 일자" onChange={(e) => set("dmnNm", e.target.value)}/>
                </Field>
                <Field id="d-abbr" label="분류어 (약어)" required>
                    <input id="d-abbr" value={form.dmnAbbr} placeholder="예) DT" onChange={(e) => set("dmnAbbr", e.target.value.toUpperCase())}/>
                </Field>
                <Field id="d-type" label="데이터 타입" required>
                    <input id="d-type" value={form.dataType} placeholder="예) VARCHAR(8), NUMERIC(15,2), TIMESTAMP"
                           onChange={(e) => set("dataType", e.target.value.toUpperCase())}/>
                </Field>
                <Field id="d-group" label="그룹">
                    <input id="d-group" value={form.dmnGroupNm} placeholder="예) 날짜" onChange={(e) => set("dmnGroupNm", e.target.value)}/>
                </Field>
                <Field id="d-dc" label="설명" full>
                    <textarea id="d-dc" value={form.dmnDc} onChange={(e) => set("dmnDc", e.target.value)}/>
                </Field>
            </div>
        </Modal>
    );
}

/* ───────── 표준단어 등록 · 수정 ───────── */
export function WordFormModal({ word, onClose, onSaved }) {
    const isNew = !word?.wordId;
    const [form, setForm] = useState(() => ({
        wordId: word?.wordId ?? "",
        wordNm: word?.wordNm ?? "",
        engNm: word?.engNm ?? "",
        engAbbrNm: word?.engAbbrNm ?? "",
        wordSe: word?.wordSe ?? "명사",
        frmWordYn: word?.frmWordYn ?? "N",
        wordDc: word?.wordDc ?? "",
        sttsCd: word?.sttsCd ?? "USE",
        rplcWordId: word?.rplcWordId ?? "",
        rplcDt: word?.rplcDt ?? "",
    }));
    const [wordOptions, setWordOptions] = useState([]);
    const [saving, setSaving] = useState(false);

    // 대체 단어 선택지 : 이 프로젝트의 자체 표준 단어 (자기 자신 제외)
    useEffect(() => {
        apiCall.get("/std/word", { srcSe: "JAS" }, (rows) => setWordOptions(rows
            .filter((r) => r.wordId !== word?.wordId)
            .map((r) => ({ value: r.wordId, label: `${r.wordNm} (${r.engAbbrNm})` }))), () => {});
    }, [word?.wordId]);

    const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

    function save() {
        setSaving(true);
        apiCall.post("/std/word", form, () => {
            setSaving(false);
            onSaved();
        }, (err) => {
            setSaving(false);
            onApiError(err);
        });
    }

    return (
        <Modal
            title={isNew ? "표준단어 등록" : `표준단어 수정 · ${word.wordNm}`}
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn primary" disabled={saving} onClick={save}>{saving ? "저장 중…" : "저장"}</button>
            </>}
        >
            <p className="chat-modal-desc">선택한 프로젝트의 자체 표준에 바로 반영됩니다. 영문약어는 영문 대문자 · 숫자 · _ 만 쓸 수 있고, 프로젝트 안에서 겹치면 저장되지 않습니다.</p>
            <div className="chat-item-grid">
                <Field id="w-nm" label="단어명" required>
                    <input id="w-nm" value={form.wordNm} placeholder="예) 고객" onChange={(e) => set("wordNm", e.target.value)}/>
                </Field>
                <Field id="w-eng" label="영문명" required>
                    <input id="w-eng" value={form.engNm} placeholder="예) Customer" onChange={(e) => set("engNm", e.target.value)}/>
                </Field>
                <Field id="w-abbr" label="영문약어" required>
                    <input id="w-abbr" value={form.engAbbrNm} placeholder="예) CUST" onChange={(e) => set("engAbbrNm", e.target.value.toUpperCase())}/>
                </Field>
                <Field id="w-se" label="형태">
                    <select id="w-se" value={form.wordSe} onChange={(e) => set("wordSe", e.target.value)}>
                        {withCurrent(storeCode.listOptions("WORD_SE", WORD_SE_OPTIONS), form.wordSe).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </Field>
                <Field id="w-stts" label="상태">
                    <select id="w-stts" value={form.sttsCd} onChange={(e) => set("sttsCd", e.target.value)}>
                        {sttsOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </Field>
                <Field id="w-frm" label="형식단어">
                    <label className="std-check-label">
                        <input id="w-frm" type="checkbox" checked={form.frmWordYn === "Y"}
                               onChange={(e) => set("frmWordYn", e.target.checked ? "Y" : "N")}/>
                        형식단어 (접두사 · 접미사처럼 단독으로 쓰지 않는 단어)
                    </label>
                </Field>
                {form.sttsCd === "DEPRECATED" && <>
                    <Field id="w-rplc" label="대체 단어">
                        <select id="w-rplc" value={form.rplcWordId} onChange={(e) => set("rplcWordId", e.target.value)}>
                            <option value="">미지정</option>
                            {wordOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                    </Field>
                    <Field id="w-rplc-dt" label="폐기 예정일">
                        <input id="w-rplc-dt" type="date" value={form.rplcDt} onChange={(e) => set("rplcDt", e.target.value)}/>
                    </Field>
                </>}
                <Field id="w-dc" label="설명" full>
                    <textarea id="w-dc" value={form.wordDc} onChange={(e) => set("wordDc", e.target.value)}/>
                </Field>
            </div>
        </Modal>
    );
}

/* ───────── 표준용어 등록 · 수정 (구성 단어 · 도메인 · 데이터 타입 확인) ───────── */
export function TermFormModal({ term, onClose, onSaved }) {
    const isNew = !term?.termId;
    const [form, setForm] = useState(() => ({
        termId: term?.termId ?? "",
        termNm: term?.termNm ?? "",
        engAbbrNm: term?.engAbbrNm ?? "",
        dmnId: term?.dmnId ?? "",
        termDc: term?.termDc ?? "",
        prvcYn: term?.prvcYn ?? "N",
        encptYn: term?.encptYn ?? "N",
        sttsCd: term?.sttsCd ?? "USE",
    }));
    const [domains, setDomains] = useState([]);
    const [check, setCheck] = useState(null);
    const [saving, setSaving] = useState(false);
    const checkSeq = useRef(0);

    useEffect(() => {
        apiCall.get("/std/domain", { srcSe: "JAS" }, setDomains, () => {});
    }, []);

    // 약어 · 도메인이 바뀌면 잠깐 기다렸다가 구성 단어를 확인한다
    useEffect(() => {
        const seq = ++checkSeq.current;
        const timer = setTimeout(() => {
            apiCall.get("/std/term/check", { engAbbrNm: form.engAbbrNm, dmnId: form.dmnId }, (res) => {
                if (seq === checkSeq.current) setCheck(res);
            }, () => {});
        }, 300);
        return () => clearTimeout(timer);
    }, [form.engAbbrNm, form.dmnId]);

    const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
    const domain = domains.find((d) => d.dmnId === form.dmnId);
    const suggested = check?.suggestedDomain;

    function save() {
        setSaving(true);
        apiCall.post("/std/term", form, () => {
            setSaving(false);
            onSaved();
        }, (err) => {
            setSaving(false);
            onApiError(err);
        });
    }

    return (
        <Modal
            title={isNew ? "표준용어 등록" : `표준용어 수정 · ${term.termNm}`}
            wide
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn primary" disabled={saving || (check?.missing?.length > 0)} onClick={save}>
                    {saving ? "저장 중…" : "저장"}
                </button>
            </>}
        >
            <p className="chat-modal-desc">영문약어는 등록된 단어 약어를 _ 로 이어 만듭니다. 구성 단어가 모두 등록돼 있어야 저장할 수 있습니다.</p>
            <div className="chat-item-grid">
                <Field id="t-nm" label="표준용어명" required>
                    <input id="t-nm" value={form.termNm} placeholder="예) 고객명" onChange={(e) => set("termNm", e.target.value)}/>
                </Field>
                <Field id="t-abbr" label="영문약어" required>
                    <input id="t-abbr" value={form.engAbbrNm} placeholder="예) CUST_NM" onChange={(e) => set("engAbbrNm", e.target.value.toUpperCase())}/>
                </Field>
                <Field id="t-dmn" label="도메인" required>
                    <select id="t-dmn" value={form.dmnId} onChange={(e) => set("dmnId", e.target.value)}>
                        <option value="">도메인 선택</option>
                        {domains.map((d) => <option key={d.dmnId} value={d.dmnId}>{d.dmnNm} ({d.dmnAbbr}) · {d.dataType}</option>)}
                    </select>
                </Field>
                <Field id="t-stts" label="상태">
                    <select id="t-stts" value={form.sttsCd} onChange={(e) => set("sttsCd", e.target.value)}>
                        {sttsOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </Field>
                <Field id="t-flag" label="보안" full>
                    <div className="std-check-row">
                        <label className="std-check-label">
                            <input type="checkbox" checked={form.prvcYn === "Y"} onChange={(e) => set("prvcYn", e.target.checked ? "Y" : "N")}/> 개인정보
                        </label>
                        <label className="std-check-label">
                            <input type="checkbox" checked={form.encptYn === "Y"} onChange={(e) => set("encptYn", e.target.checked ? "Y" : "N")}/> 암호화 대상
                        </label>
                    </div>
                </Field>
                <Field id="t-dc" label="설명" full>
                    <textarea id="t-dc" value={form.termDc} onChange={(e) => set("termDc", e.target.value)}/>
                </Field>
            </div>

            {/* 구성 단어 · 도메인 확인 */}
            <div className="std-term-check">
                <div className="std-term-check-title">구성 단어</div>
                {check?.parts?.length > 0 ? (
                    <div className="std-part-list">
                        {check.parts.map((p, i) => (
                            <span key={i} className={"std-part" + (!p.wordId ? " missing" : p.sttsCd === "DEPRECATED" ? " warn" : "")}>
                                <span className="std-abbr">{p.abbr}</span>
                                {p.wordId ? ` ${p.wordNm}` : " 미등록"}
                                {p.sttsCd === "DEPRECATED" && " · 폐기예정"}
                            </span>
                        ))}
                    </div>
                ) : <div className="std-sub">영문약어를 입력하면 구성 단어를 확인합니다.</div>}
                {check?.missing?.length > 0 && (
                    <div className="std-check-msg danger">미등록 단어({check.missing.join(", ")})를 먼저 표준단어로 등록해 주세요.</div>
                )}

                <div className="std-term-check-title">도메인 · 데이터 타입</div>
                {domain ? (
                    <div className="std-sub">
                        {domain.dmnNm} (<span className="std-abbr">{domain.dmnAbbr}</span>) · <span className="std-abbr">{domain.dataType}</span>
                        {suggested && suggested.dmnId !== domain.dmnId &&
                            <span className="std-check-msg warn"> 마지막 단어 기준 추천 도메인은 {suggested.dmnNm}({suggested.dmnAbbr}) 입니다.</span>}
                    </div>
                ) : suggested ? (
                    <div className="std-sub">
                        추천 : {suggested.dmnNm} (<span className="std-abbr">{suggested.dmnAbbr}</span>) · <span className="std-abbr">{suggested.dataType}</span>
                        <button type="button" className="chat-btn std-inline-btn" onClick={() => set("dmnId", suggested.dmnId)}>적용</button>
                    </div>
                ) : <div className="std-sub">도메인을 선택해 주세요.</div>}
            </div>
        </Modal>
    );
}

/* ───────── 엑셀 업로드 : 양식 받기 → 파일 선택 → 일괄 등록 (하나라도 틀리면 저장하지 않음) ───────── */
export function UploadModal({ stdSe, onClose, onSaved }) {
    const seNm = stdSe === "WORD" ? "표준단어" : "표준용어";
    const [file, setFile] = useState(null);
    const [result, setResult] = useState(null);
    const [uploading, setUploading] = useState(false);

    function downloadTemplate() {
        apiCall.download("/std/upload/template", { stdSe }, `${seNm}_업로드_양식.xlsx`, onApiError);
    }

    function upload() {
        if (!file) return;
        const formData = new FormData();
        formData.append("stdSe", stdSe);
        formData.append("file", file);
        setUploading(true);
        apiCall.upload("/std/upload", formData, (res) => {
            setUploading(false);
            if (res.ok) {
                alert(`${seNm} ${res.count}건을 등록했습니다.`
                    + (res.skipCnt > 0 ? `\n이미 같은 명칭 · 약어로 등록된 ${res.skipCnt}건은 건너뛰었습니다.` : ""));
                onSaved();
            } else {
                setResult(res);
            }
        }, (err) => {
            setUploading(false);
            onApiError(err);
        });
    }

    return (
        <Modal
            title={`${seNm} 엑셀 업로드`}
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>닫기</button>
                <button type="button" className="chat-btn primary" disabled={!file || uploading} onClick={upload}>
                    {uploading ? "등록 중…" : "일괄 등록"}
                </button>
            </>}
        >
            <p className="chat-modal-desc">
                양식의 2번째 행부터 입력해 올리세요(.xlsx · .csv, 최대 2,000행).
                {stdSe === "TERM" && " 구성 단어는 미리 표준단어로 등록돼 있어야 하고, 도메인은 도메인 약어로 적습니다."}
                {" "}이미 같은 명칭 · 약어로 등록된 행은 건너뜁니다. 나머지 행이 모두 검사를 통과해야 등록되며, 하나라도 틀리면 아무것도 저장하지 않습니다.
            </p>
            <div className="std-upload-row">
                <button type="button" className="chat-btn" onClick={downloadTemplate}>⬇ 양식 받기</button>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }}/>
            </div>
            {result && (
                <div className="std-upload-errors">
                    <div className="std-check-msg danger">
                        {result.total}행 중 오류 {result.errorCnt}건이 있어 등록하지 않았습니다. 고친 뒤 다시 올려 주세요.
                        {result.skipCnt > 0 && ` (이미 등록된 ${result.skipCnt}건은 건너뜀)`}
                        {result.errorCnt > result.errors.length && ` (앞의 ${result.errors.length}건만 표시)`}
                    </div>
                    <ul>
                        {result.errors.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                </div>
            )}
        </Modal>
    );
}
