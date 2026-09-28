import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";

export default function BoardDetail() {
    const location = useLocation();
    const navigate = useNavigate();

    const id = location.state?.id;
    const [data, setData] = useState(null);

    useEffect(() => {
        apiCall.get("/sample/board/detail", { id: id },
            (res) => setData(res),
            (err) => console.log(err),
        );
    }, [id]);

    function goList()  { navigate("/sample/SampleBoard"); }

    function goEdit() {
        apiCall.put(
            "/sample/board",
            data,
            (res) => {
                alert("저장하였습니다.");
            },
            (err) => {
                alert("저장에 실패하였습니다.");
            }
        )
    }

    return (
        <div className="main">
            <div className="content">

                <div className="board-title">
                    <h1>게시글 상세</h1>
                </div>

                <div className="detail-form">
                    <div className="form-row">
                        <div className="form-label">분류</div>
                        <div className="form-value">
                            <input type="text" className="form-input" value={data?.car} readOnly />
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-label">제목</div>
                        <div className="form-value">
                            <input type="text" className="form-input" value={data?.title} readOnly />
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-label">작성자</div>
                        <div className="form-value">{data?.author}</div>
                    </div>

                    <div className="form-row">
                        <div className="form-label">작성일</div>
                        <div className="form-value">{data?.date}</div>
                    </div>

                    <div className="form-row">
                        <div className="form-label">조회수</div>
                        <div className="form-value">{data?.views}</div>
                    </div>

                    <div className="form-row form-row-textarea">
                        <div className="form-label">내용</div>
                        <div className="form-value">
                            <textarea className="form-textarea" value={data?.content} readOnly />
                        </div>
                    </div>
                </div>

                {/* 버튼 */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-reset" onClick={goEdit}>수정</button>
                        <button className="btn-delete">삭제</button>
                        <button className="btn-reset" onClick={goList}>목록</button>
                    </div>
                </div>
            </div>
        </div>
    );
}