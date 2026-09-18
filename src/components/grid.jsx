import { useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";

export default function Grid({ headers = [], apiUrl = '', param = {}, pagination = 0, rowClick = ()=>{} }) {
    const [dataList, setDataList] = useState([]);
    const [page, setPage] = useState(1);

    const totalPage = pagination > 0 ? Math.ceil(dataList.length / pagination) : 1;

    useEffect(() => {
        apiCall.get(apiUrl, param,
            (res) => {
                setDataList(res);
                setPage(1);
            },
            (err) => {
                alert('데이터를 불러오는 중 에러가 발생하였습니다.');
            }
        );
    }, [apiUrl]);

    const filtered = pagination > 0
        ? dataList.slice((page - 1) * pagination, page * pagination)
        : dataList;

    return (
        <div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                    <tr>
                        {headers.map((item) => (
                            <th key={item.title}>{item.title}</th>
                        ))}
                    </tr>
                    </thead>
                    <tbody>
                    {dataList.length === 0 && (
                        <tr>
                            <td colSpan={headers.length} className="empty">검색 결과가 없습니다.</td>
                        </tr>
                    )}
                    {filtered.map((data) => (
                        <tr key={data.id} onClick={ () => rowClick(data)}>
                            {headers.map((item) => (
                                <td key={data.id + '-' + item.field}>{data[item.field]}</td>
                            ))}
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>

            {pagination > 0 && (
                <div className="pagination">
                    <button className="pg-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
                    {[-2, -1, 0, 1, 2].map((n) => {
                        const nowPage = page + n;
                        if (nowPage < 1 || nowPage > totalPage) {
                            return null;
                        }
                        return (
                            <button
                                key={nowPage}
                                className={"pg-btn" + (0 === n ? " active" : "")}
                                onClick={() => setPage(nowPage)}
                            >
                                {nowPage}
                            </button>
                        );
                    })}
                    <button className="pg-btn" disabled={page === totalPage} onClick={() => setPage(page + 1)}>›</button>
                </div>
            )}
        </div>
    );
}