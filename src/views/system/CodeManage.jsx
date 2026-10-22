import {useRef, useState} from "react";
import Grid from '@/components/grid.jsx'
import { useNavigate } from 'react-router-dom';
import { Button, Input, FormProvider } from "@/components/InputForm.jsx"
import apiCall from "@/js/api-call.js";
import { flushSync } from "react-dom";

export default function CodeManage() {
    const navigate = useNavigate();
    const [gridHeader, setGridHeader] = useState([
        { title: '코드ID', field: 'codeId', edit: {type: 'text', required: true, createOnly: true}, },
        { title: '코드명', field: 'codeNm', edit: {type: 'text', required: true}, },
        { title: '코드설명', field: 'codeDc', edit: {type: 'text', required: false}, },
        { title: '생성일자', field: 'crtDt', },
    ]);
    const gridAPIUrl = '/system/code';
    const [param, setParam] = useState({
        codeId: "",
        codeNm: "",
    });
    const gridRef = useRef(null);

    function search() {
        gridRef.current.doSearch();
    }

    function save(changes) {
        console.log(changes);
        if(!confirm("저장하시겠습니까?")) {
            return false;
        }

        apiCall.post(
            "/system/code",
            changes,
            (res) => {
                alert("저장에 성공하였습니다.");
                search();
            },
            (err) => {
                alert("저장에 실패하였습니다.")
                console.log(err);
            }
        )
    }

    function reset() {
        flushSync(() => setParam({ codeId: "", codeNm: "" }));
        search();
    }

    // 신규 추가 중인(저장 전) 행은 상세로 이동할 수 없다
    function goDetail(row) {
        if (row._status === 'C') return;
        navigate('/system/CodeDetail', { state: { codeId: row.codeId } });
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>코드관리</h1>
                    <p>시스템 코드 관리</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <FormProvider data={param} setData={setParam}>
                        <div className="search-row">
                            <div>
                                <label className="search-label">코드명</label>
                                <Input value={param.codeNm} id="codeNm"/>
                            </div>
                            <div>
                                <label className="search-label">코드ID</label>
                                <Input value={param.codeId} id="codeId"/>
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
                    rowClick={goDetail}
                    rowButtons={['C','D','U']}
                    onSave={save}
                />
            </div>
        </div>
    );
}