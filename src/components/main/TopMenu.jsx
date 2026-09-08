import storeMenu from "@/js/store/store-menu.js";
import {useLocation} from "react-router-dom";
export default function SideBar() {
    const location = useLocation();
    const menuInfo = storeMenu.getMenuInfo(location.pathname);

    return (
        <div className="topbar">
            <div className="page-title">{menuInfo.menuNm}</div>
            <div className="search">
                <span className="ic">🔍</span>
                <input type="text" placeholder="검색..." />
            </div>
            <button className="icon-btn" title="알림">🔔</button>
            <button className="icon-btn" title="새로 만들기">＋</button>
        </div>
    )
}
