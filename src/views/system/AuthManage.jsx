import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import storeCode from "@/js/store/store-code.js";
import { Button, Input, FormProvider } from "@/components/InputForm.jsx"

// 사용여부 : 공통코드 C001 (이름 · 정렬만 코드관리에서, 값 Y / N 은 고정)
const USE_YN_OPTIONS = [
    { value: 'Y', label: '사용' },
    { value: 'N', label: '미사용' },
];

export default function AuthManage() {
    const gridHeader = [
        { title: '권한ID', field: 'authId', edit: { type: 'text', required: true, createOnly: true }, },
        { title: '권한명', field: 'authNm', edit: { type: 'text', required: true }, },
        { title: '권한설명', field: 'authDc', edit: { type: 'text' }, },
        { title: '사용여부', field: 'useYn', edit: { type: 'select', options: storeCode.fixedOptions('C001', USE_YN_OPTIONS), default: 'Y' }, },
        { title: '생성일자', field: 'crtDt', },
    ];
    const gridAPIUrl = '/system/auth';
    const [param, setParam] = useState({
        authId: "",
        authNm: "",
    });
    const gridRef = useRef(null);

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        flushSync(() => setParam({ authId: "", authNm: "" }));
        search();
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

        apiCall.post("/system/auth", changes,
            () => {
                alert("저장하였습니다.");
                search();
            },
            (err) => {
                alert(err?.message || "저장에 실패하였습니다.");
                console.log(err);
            },
        );
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>권한관리</h1>
                    <p>시스템 권한을 등록하고 관리합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <FormProvider data={param} setData={setParam}>
                        <div className="search-row">
                            <div>
                                <label className="search-label">권한ID</label>
                                <Input value={param.authId} id="authId"/>
                            </div>
                            <div>
                                <label className="search-label">권한명</label>
                                <Input value={param.authNm} id="authNm"/>
                            </div>
                        </div>
                    </FormProvider>
                </div>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <Button variant="search" validate={['R']} onClick={search}>🔍 검색</Button>
                        <Button variant="reset" validate={['R']} onClick={reset}>초기화</Button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={gridHeader}
                    apiUrl={gridAPIUrl}
                    param={param}
                    ref={gridRef}
                    rowButtons={['C', 'D', 'U']}
                    onSave={save}
                />
            </div>
        </div>
    );
}
