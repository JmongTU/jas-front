import storeMenu from "@/js/store/store-menu.js";
import {useLocation} from "react-router-dom";
// 메뉴에 등록되지 않은 고정 화면의 제목
const DEFAULT_TITLES = {
    '/main/MyPage': '마이페이지',
};

export default function SideBar() {
    const location = useLocation();
    const menuInfo = storeMenu.getMenuInfo(location.pathname);

    return (
        <div className="topbar">
            <div className="page-title">{menuInfo?.menuNm ?? DEFAULT_TITLES[location.pathname] ?? ''}</div>
            <div className="search">
                <span className="ic">🔍</span>
                <input type="text" placeholder="검색..." />
            </div>
            <button className="icon-btn" title="알림">🔔</button>
            <button className="icon-btn" title="새로 만들기">＋</button>
        </div>
    )
}
