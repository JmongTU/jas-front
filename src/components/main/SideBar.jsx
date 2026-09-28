import storeMenu from '@/js/store/store-menu.js'
import storeSession from '@/js/store/store-session.js'
import {NavLink} from "react-router-dom";
import { useState, useEffect, useRef } from "react";

export default function SideBar() {
    const menuTreeList = storeMenu.getMenuTreeList();
    console.log(menuTreeList)
    const userInfo = storeSession.getUseInfo();
    const [userOpen, setUserOpen] = useState(false);
    const footRef = useRef(null);

    useEffect(() => {
        if (!userOpen) return;

        function handleClickOutside(e) {
            if (footRef.current && !footRef.current.contains(e.target)) {
                setUserOpen(false);
            }
        }

        function handleEsc(e) {
            if (e.key === "Escape") setUserOpen(false);
        }

        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener("keydown", handleEsc);

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
            document.removeEventListener("keydown", handleEsc);
        };
    }, [userOpen]);

    function logout() {

    }

    return (
        <aside className="sidebar">
            <div className="logo">
                <span className="mark"><img src="/favicon.svg" alt="" className="img"/></span>
                <span>짜스</span>
            </div>

            <div className="nav-label">메뉴</div>
            {
                menuTreeList
                    .filter((item) => item.leftMenuYn === 'Y' && item.upperMenuId === '0')
                    .map((item) => (
                        <MenuNode key={item.menuId} node={item} />
                    ))
            }
            <div className="sidebar-foot">
                {userOpen && (
                    <div className="user-popover">
                        <button className="pop-item" onClick={() => { setUserOpen(false); navigate("/mypage"); }}>
                            <span className="ic">👤</span> 마이페이지
                        </button>
                        <button className="pop-item danger" onClick={logout}>
                            <span className="ic">↩</span> 로그아웃
                        </button>
                    </div>
                )}

                <div className={"user" + (userOpen ? " active" : "")}
                    onClick={() => setUserOpen((v) => !v)}>
                    <div className="avatar">{userInfo.userNm.substring(0,1)}</div>
                    <div>
                        <div className="name">{userInfo.userNm}</div>
                        <div className="mail">user@example.com</div>
                    </div>
                </div>
            </div>
        </aside>
    );
}

function MenuNode({ node }) {
    const children = (node.childrows || []).filter((c) => c.leftMenuYn === 'Y');
    const hasChildren = children.length > 0;

    if (node.menuUrl && !hasChildren) {
        return (
            <NavLink
                to={node.menuUrl}
                className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
            >
                <span className={`ic ic-${node.icon}`}></span> {node.menuNm}
            </NavLink>
        );
    }

    if (hasChildren) {
        return (
            <div className="nav-group">
                <div className="nav-item nav-parent">
                    <span className={`ic ic-${node.icon}`}></span> {node.menuNm}
                </div>
                <div className="nav-sub">
                    {children.map((child) => (
                        <MenuNode key={child.menuId} node={child} />
                    ))}
                </div>
            </div>
        );
    }

    return null;
}