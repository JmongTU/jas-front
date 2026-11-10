import { PrcsBadge } from "@/components/std/HistBadge.jsx"

/* 신청 항목 : 확정 차수가 있는 항목은 그 변경 상세로 이동한다 (변경 상세 · 처리 이력) */
export default function ReqItemTable({ items, currentHistNo, onOpenHist }) {
    return (
        <div className="card board-card">
            <table className="board-table">
                <thead>
                    <tr><th>순번</th><th>구분</th><th>한글명</th><th>영문약어</th><th>도메인 / 타입</th><th>설명</th><th className="center">결과</th><th className="center">변경 이력</th></tr>
                </thead>
                <tbody>
                    {items.length === 0 && <tr><td colSpan={8} className="empty">신청 항목이 없습니다.</td></tr>}
                    {items.map((item) => (
                        <tr key={item.itemSn} className={item.histNo && item.histNo === currentHistNo ? 'hist-changed' : undefined}>
                            <td>{item.itemSn}</td>
                            <td>{item.itemSeNm}</td>
                            <td>{item.koNm}</td>
                            <td className="std-abbr">{item.engAbbrNm || '-'}</td>
                            <td className="std-abbr">{item.dmnAbbr || item.dataType || '-'}</td>
                            <td>{item.itemDc || '-'}</td>
                            <td className="center"><PrcsBadge sttsCd={item.sttsCd}/></td>
                            <td className="center">
                                {item.histNo
                                    ? <button type="button" className="chat-btn hist-link" onClick={() => onOpenHist(item.histNo)}>{item.histNo}</button>
                                    : <span className="std-sub">-</span>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
