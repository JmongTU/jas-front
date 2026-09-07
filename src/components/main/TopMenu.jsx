export default function SideBar() {
    return (
        <div className="topbar">
            <div className="page-title">홈</div>
            <div className="search">
                <span className="ic">🔍</span>
                <input type="text" placeholder="검색..." />
            </div>
            <button className="icon-btn" title="알림">🔔</button>
            <button className="icon-btn" title="새로 만들기">＋</button>
        </div>
    )
}
