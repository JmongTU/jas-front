import storeMenu from '@/js/store/store-menu.js'
import storeSession from '@/js/store/store-session.js'
import storeChat from '@/js/store/store-chat.js'
import { landingPath } from '@/js/default-menu.js'
import {NavLink, useLocation, useNavigate} from "react-router-dom";
import { useState, useEffect, useRef } from "react";

export default function SideBar() {
    const navigate = useNavigate();
    const menuTreeList = storeMenu.getMenuTreeList();
    const homePath = landingPath(storeMenu.getMenuList());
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

    // 토큰은 서버에 저장하지 않는 JWT 이므로 브라우저의 로그인 정보를 지우고 로그인 화면으로 이동
    function logout() {
        setUserOpen(false);
        storeSession.clear();
        navigate("/", { replace: true });
    }

    return (
        <aside className="sidebar">
            {/* 로고 : 홈으로 (홈 권한이 없으면 첫 화면) */}
            <NavLink to={homePath} className="logo" aria-label="홈으로">
                <span className="mark"><img src="/favicon.svg" alt="" className="img"/></span>
                <span>짜스</span>
            </NavLink>

            <div className="nav-scroll">
                <div className="nav-label">메뉴</div>
                {
                    menuTreeList
                        .filter((item) => item.leftMenuYn === 'Y')
                        .map((item) => (
                            <MenuNode key={item.menuId} node={item} />
                        ))
                }
            </div>
            <div className="sidebar-foot" ref={footRef}>
                {userOpen && (
                    <div className="user-popover">
                        <button className="pop-item" onClick={() => { setUserOpen(false); navigate("/main/MyPage"); }}>
                            <span className="ic">👤</span> 마이페이지
                        </button>
                        <button className="pop-item danger" onClick={logout}>
                            <span className="ic">↩</span> 로그아웃
                        </button>
                    </div>
                )}

                <div className={"user" + (userOpen ? " active" : "")}
                    onClick={() => setUserOpen((v) => !v)}>
                    <div className="avatar">{(userInfo.userNm || "").substring(0,1)}</div>
                    <div>
                        <div className="name">{userInfo.userNm}</div>
                        <div className="mail">{userInfo.userId}</div>
                    </div>
                </div>
            </div>
        </aside>
    );
}

/* 이 메뉴나 그 아래(메뉴에 안 보이는 상세 화면 포함)에 지금 경로가 있는지 */
function containsPath(node, pathname) {
    return node.menuUrl === pathname || (node.childrows || []).some((child) => containsPath(child, pathname));
}

function MenuNode({ node }) {
    const { pathname } = useLocation();
    const [toggle, setToggle] = useState({ path: null, open: false });
    const chatPath = storeChat((state) => state.path);
    const children = (node.childrows || []).filter((c) => c.leftMenuYn === 'Y');
    const hasChildren = children.length > 0;

    if (node.menuUrl && !hasChildren) {
        return (
            <>
                <NavLink
                    to={node.menuUrl}
                    className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
                >
                    <span className={`ic ic-${node.icon}`}></span> {node.menuNm}
                </NavLink>
                {node.menuUrl === chatPath && <ChatChannelNav />}
            </>
        );
    }

    if (hasChildren) {
        // 지금 화면이 이 그룹 안이면 펼쳐 둔다 (마우스를 치워도 접히지 않게). 부모를 누르면 접기 / 펼치기
        // 직접 접고 펼친 상태는 그 화면에서만 유지하고, 다른 화면으로 가면 다시 현재 위치 기준으로 정한다
        const activeInside = containsPath(node, pathname);
        const open = toggle.path === pathname ? toggle.open : activeInside;
        return (
            <div className={"nav-group" + (open ? " open" : "") + (activeInside ? " active-inside" : "")}>
                <div className="nav-item nav-parent" role="button" tabIndex={0} aria-expanded={open}
                     onClick={() => setToggle({ path: pathname, open: !open })}
                     onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setToggle({ path: pathname, open: !open }))}>
                    <span className={`ic ic-${node.icon}`}></span> {node.menuNm}
                    <span className="arrow">›</span>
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
/* 채팅 화면에서 채팅 메뉴 아래에 채널 목록 펼침 (미읽음 배지 포함) */
function ChatChannelNav() {
    const channels = storeChat((state) => state.channels);
    const activeId = storeChat((state) => state.activeId);
    const connected = storeChat((state) => state.connected);
    const select = storeChat((state) => state.select);

    if (channels.length === 0) return null;

    const groups = [
        ["채널", channels.filter((c) => c.channelSe !== "DM")],
        ["다이렉트 메시지", channels.filter((c) => c.channelSe === "DM")],
    ];

    return (
        <nav className="nav-sub open" aria-label="채팅 채널">
            {groups.filter(([, list]) => list.length > 0).map(([label, list]) => (
                <div key={label}>
                    <div className="nav-sub-label">{label}</div>
                    {list.map((channel) => {
                        const active = channel.channelId === activeId;
                        const unread = !active && channel.unreadCnt > 0;
                        return (
                            <button
                                key={channel.channelId}
                                type="button"
                                className={"nav-item nav-channel" + (active ? " active" : "") + (unread ? " unread" : "")}
                                aria-current={active ? "page" : undefined}
                                onClick={() => select?.(channel.channelId)}
                            >
                                <span className="name">{channel.channelSe === "DM" ? "@" : "#"} {channel.channelNm}</span>
                                {unread && (
                                    <span className="nav-badge" aria-label={`읽지 않은 메시지 ${channel.unreadCnt}건`}>
                                        {channel.unreadCnt > 99 ? "99+" : channel.unreadCnt}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            ))}
            {!connected && <div className="nav-sub-label">실시간 연결 중…</div>}
        </nav>
    );
}
