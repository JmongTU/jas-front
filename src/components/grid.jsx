import {useEffect, useState} from "react";
import apiCall from "@/js/api-call.js";

export default function Grid({ headers, apiUrl, param }) {
    const [page, setPage] = useState(1);
    const [dataList, setDataList] = useState([]);

    useEffect(() => {
        apiCall.get(apiUrl, param,
            (res) => {
                setDataList(res.list);
            },
            (err) => {
                alert('데이터를 불러오는 중 에러가 발생하였습니다.')
            }
        );

    }, [apiUrl]);


    return (
        <div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                        <tr>
                            {headers.map((item) => (
                                <th>{item.title}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                    {dataList.length === 0 && (
                        <tr>
                            <td colSpan={headers.length} className="empty">검색 결과가 없습니다.</td>
                        </tr>
                    )}
                    {dataList.map((data) => (
                        <tr key={data.id}>
                            {
                                headers.map((item) => (
                                    <td className="">{data[item.field]}</td>
                                ))
                            }
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>

            {/* ───────── 페이지네이션 영역 ───────── */}
            <div className="pagination">
                <button className="pg-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
                {[1, 2, 3].map((n) => (
                    <button
                        key={n}
                        className={"pg-btn" + (page === n ? " active" : "")}
                        onClick={() => setPage(n)}
                    >
                        {n}
                    </button>
                ))}
                <button className="pg-btn" onClick={() => setPage(page + 1)}>›</button>
            </div>
        </div>
    );
}