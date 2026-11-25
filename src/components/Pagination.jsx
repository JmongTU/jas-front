/*
 * 페이지 번호 (목록 공통)
 *   번호는 10개씩 묶어 보여 준다 : 1~10, 11~20 ...  (지금 페이지가 속한 묶음)
 *   « » : 이전 / 다음 묶음으로 (이전 묶음의 마지막 페이지, 다음 묶음의 첫 페이지)
 *   ‹ › : 한 페이지씩. 묶음 끝에서 넘기면 다음 묶음 번호로 바뀐다
 */
const BLOCK = 10;

export default function Pagination({ page, totalPage, setPage, hideSingle = false }) {
    if (hideSingle && totalPage <= 1) return null;

    const start = Math.floor((page - 1) / BLOCK) * BLOCK + 1;
    const end = Math.min(totalPage, start + BLOCK - 1);
    const numbers = [];
    for (let n = start; n <= end; n += 1) numbers.push(n);

    return (
        <div className="pagination">
            <button className="pg-btn" disabled={start === 1} onClick={() => setPage(start - 1)} title="이전 10페이지">«</button>
            <button className="pg-btn" disabled={page <= 1} onClick={() => setPage(page - 1)} title="이전 페이지">‹</button>
            {numbers.map((n) => (
                <button key={n} className={"pg-btn" + (n === page ? " active" : "")} onClick={() => setPage(n)}>{n}</button>
            ))}
            <button className="pg-btn" disabled={page >= totalPage} onClick={() => setPage(page + 1)} title="다음 페이지">›</button>
            <button className="pg-btn" disabled={end >= totalPage} onClick={() => setPage(end + 1)} title="다음 10페이지">»</button>
        </div>
    );
}
