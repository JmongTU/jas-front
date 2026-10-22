import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import { Button, Input, FormProvider, Textarea } from "@/components/InputForm.jsx"

export default function BoardDetail() {
    const location = useLocation();
    const navigate = useNavigate();
    const id = location.state?.id;
    const [data, setData] = useState({
        "car": "",
        "title": "",
        "author": "",
        "date": "",
        "views": "",
        "content": "",
    });

    useEffect(() => {
        apiCall.get("/sample/board/detail", { id: id },
            (res) => setData(res),
            (err) => {
                console.log(err);
                alert("조회에 실패하였습니다.");
            },
        );
    }, [id]);

    function goList()  { navigate("/sample/SampleBoard"); }

    function goSave() {
        if(!confirm("저장하시겠습니까?")) {
            return false;
        }

        apiCall.put(
            "/sample/board",
            data,
            (res) => {
                if(res.res > 0) {
                    alert("저장하였습니다.");
                } else {
                    alert("저장에 실패하였습니다.");
                }
            },
            (err) => {
                alert("저장에 실패하였습니다.");
            }
        )
    }

    function goDelete() {
        if(!confirm("삭제하시겠습니까?")) {
            return false;
        }

        apiCall.delete(
            "/sample/board",
            data,
            (res) => {
                alert("삭제하였습니다.");
                navigate('/sample/SampleBoard');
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

                <FormProvider data={data} setData={setData}>
                    <div className="detail-form">
                        <div className="form-row">
                            <div className="form-label">분류</div>
                            <div className="form-value">
                                <Input value={data.car} id="car" panel="board" required />
                            </div>
                        </div>

                        <div className="form-row">
                            <div className="form-label">제목</div>
                            <div className="form-value">
                                <Input value={data.title} id="title" panel="board" required />
                            </div>
                        </div>

                        <div className="form-row">
                            <div className="form-label">작성자</div>
                            <div className="form-value">{data.author}</div>
                        </div>

                        <div className="form-row">
                            <div className="form-label">작성일</div>
                            <div className="form-value">{data.date}</div>
                        </div>

                        <div className="form-row">
                            <div className="form-label">조회수</div>
                            <div className="form-value">{data.views}</div>
                        </div>

                        <div className="form-row form-row-textarea">
                            <div className="form-label">내용</div>
                            <div className="form-value">
                                <Textarea value={data.content} id="content" />
                            </div>
                        </div>
                    </div>
                </FormProvider>

                {/* 버튼 */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <Button variant="reset" panel="board" onClick={goSave}>수정</Button>
                        <Button variant="delete" onClick={goDelete}>삭제</Button>
                        <Button variant="reset" onClick={goList}>목록</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}