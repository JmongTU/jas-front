import {useRef, useState} from "react";
import Grid from '@/components/grid.jsx'
import { useNavigate } from 'react-router-dom';
import { Input, FormProvider } from "@/components/InputForm.jsx"

export default function CodeManage() {
    const navigate = useNavigate();
    const [gridHeader, setGridHeader] = useState([
        { title: '코드명', field: 'codeNm', edit: {type: 'text'}, },
        { title: '코드값', field: 'codeVal', edit: {type: 'text'}, },
        { title: '생성일자', field: 'crtDt', },
    ]);
    const gridAPIUrl = '/system/code';
    const [param, setParam] = useState({
        codeVal: "",
        codeNm: "",
    });
    const gridRef = useRef(null);

    function search() {
        gridRef.current.doSearch();
    }

    function save(changes) {
        console.log(changes)
    }

    function reset() {
        setParam({codeVal: "", codeNm: ""})
        search();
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
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row">
                        <div>
                            <label className="search-label">코드명</label>
                            <Input value={param.codeVal} id="codeVal"/>
                        </div>
                        <div>
                            <label className="search-label">코드값</label>
                            <Input value={param.codeNm} id="codeNm"/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 검색</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={gridHeader}
                    apiUrl={gridAPIUrl}
                    param={param}
                    ref={gridRef}
                    rowButtons={['C','D','U']}
                    onSave={save}
                />
            </div>
        </div>
    );
}