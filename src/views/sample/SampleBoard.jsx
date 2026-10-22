import { useState, useRef } from "react";
import Grid from '@/components/grid.jsx'
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/InputForm.jsx"

export default function SampleBoard() {
    const navigate = useNavigate();
    const [gridHeader, setGridHeader] = useState([
        { title: 'ID', field: 'id', },
        { title: '카테고리', field: 'car', },
        { title: '제목', field: 'title', },
        { title: '등록자', field: 'author', },
        { title: '등록일자', field: 'date', },
        { title: '조회수', field: 'views', },
    ]);
    const param = {};
    const gridAPIUrl = '/sample/board';
    const [catInput, setCatInput] = useState("전체");
    const [keywordInput, setKeywordInput] = useState("");
    const gridRef = useRef(null);

    function search() {
        gridRef.current.doSearch();
    }

    function goWrite() {
        navigate("/sample/BoardCreate");
    }

    function navigateToDetail(row) {
        navigate('/sample/BoardDetail', {state: {id: row.id}});
    }

    function reset() {
        setCatInput("전체");
        setKeywordInput("");
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>게시판</h1>
                    <p>샘플용 게시판</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <div className="search-row">
                        <label className="search-label">분류</label>
                        <select
                            className="search-select"
                            value={catInput}
                            onChange={(e) => setCatInput(e.target.value)}
                        >
                        </select>

                        <label className="search-label">검색어</label>
                        <input
                            type="text"
                            className="search-input"
                            placeholder="제목 · 작성자"
                            value={keywordInput}
                            onChange={(e) => setKeywordInput(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && search()}
                        />
                    </div>
                </div>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <Button variant="search" onClick={search}>🔍 검색</Button>
                        <Button variant="reset" onClick={reset}>초기화</Button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={gridHeader}
                    apiUrl={gridAPIUrl}
                    param={param}
                    pagination={10}
                    rowClick={navigateToDetail}
                    ref={gridRef}
                />

                <div className="board-buttons">
                    <div className="btn-left">
                    </div>
                    <div className="btn-right">
                        <Button variant="write" onClick={goWrite}>＋ 글쓰기</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}