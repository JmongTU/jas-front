import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Grid from '@/components/grid.jsx'
import { Button } from "@/components/InputForm.jsx"
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js";
import storeCode from "@/js/store/store-code.js";

// 사용여부 : 공통코드 C001 (이름 · 정렬만 코드관리에서, 값 Y / N 은 고정)
const USE_YN_OPTIONS = [
    { value: 'Y', label: '사용' },
    { value: 'N', label: '미사용' },
];

export default function CodeDetail() {
    const location = useLocation();
    const navigate = useNavigate();
    const codeId = location.state?.codeId;
    const gridRef = useRef(null);
    const [code, setCode] = useState({});

    const gridHeader = [
        { title: '하위코드ID', field: 'dtlCodeId', edit: { type: 'text', required: true, createOnly: true }, },
        { title: '하위코드명', field: 'dtlCodeNm', edit: { type: 'text', required: true }, },
        { title: '설명', field: 'dtlCodeDc', edit: { type: 'text' }, },
        { title: '정렬', field: 'sortOrd', edit: { type: 'number', default: 1 }, },
        { title: '사용여부', field: 'useYn', edit: { type: 'select', options: storeCode.fixedOptions('C001', USE_YN_OPTIONS), default: 'Y' }, },
        { title: '생성일자', field: 'crtDt', },
    ];

    useEffect(() => {
        if (!codeId) {
            alert("잘못된 접근입니다.");
            goList();
            return;
        }

        apiCall.get("/system/code/detail", { codeId: codeId },
            (res) => setCode(res),
            (err) => {
                console.log(err);
                alert("조회에 실패하였습니다.");
            },
        );
    }, [codeId]);

    function goList() { navigate("/system/CodeManage"); }

    function search() {
        gridRef.current.doSearch();
    }

    function save(changes) {
        const { addRows, delRows, updRows } = changes;
        if (addRows.length + delRows.length + updRows.length === 0) {
            alert("변경된 내용이 없습니다.");
            return false;
        }

        if (!confirm("저장하시겠습니까?")) {
            return false;
        }

        apiCall.post("/system/code/dtl", { codeId: codeId, ...changes },
            () => {
                alert("저장하였습니다.");
                search();
                // 하위코드가 바뀌었으므로 Select 옵션용 코드도 다시 받아 둔다
                apiCall.get("/system/code/session", {}, (res) => storeSession.setCode(res));
            },
            (err) => {
                alert(err?.message || "저장에 실패하였습니다.");
                console.log(err);
            },
        );
    }

    if (!codeId) return null;

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>코드 상세</h1>
                    <p>메인코드 정보와 하위코드를 관리합니다.</p>
                </div>

                {/* ───────── 메인코드 정보 ───────── */}
                <div className="detail-form">
                    <div className="form-row">
                        <div className="form-label">코드ID</div>
                        <div className="form-value">{code.codeId}</div>
                    </div>
                    <div className="form-row">
                        <div className="form-label">코드명</div>
                        <div className="form-value">{code.codeNm}</div>
                    </div>
                    <div className="form-row">
                        <div className="form-label">코드설명</div>
                        <div className="form-value">{code.codeDc}</div>
                    </div>
                    <div className="form-row">
                        <div className="form-label">생성일자</div>
                        <div className="form-value">{code.crtDt}</div>
                    </div>
                </div>

                {/* ───────── 하위코드 목록 ───────── */}
                <div className="board-buttons">
                    <div className="menu-list-title">
                        <strong>하위코드 목록</strong>
                    </div>
                </div>

                <Grid
                    headers={gridHeader}
                    apiUrl="/system/code/dtl"
                    param={{ codeId: codeId }}
                    ref={gridRef}
                    rowButtons={['C', 'D', 'U']}
                    onSave={save}
                />

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right mt15">
                        <Button variant="reset" onClick={goList}>목록</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
