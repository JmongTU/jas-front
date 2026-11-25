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

            <nav className="nav-scroll" aria-label="메뉴">
                {
                    menuTreeList
                        .filter((item) => item.leftMenuYn === 'Y')
                        .map((item) => (
                            <MenuNode key={item.menuId} node={item} />
                        ))
                }
            </nav>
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

/* 메뉴 아이콘 (아이콘이 없는 메뉴는 그리지 않는다) */
function MenuIcon({ icon }) {
    return icon ? <span className={`ic ic-${icon}`}></span> : null;
}

/* 메뉴 한 개
   - 화면 있음 · 하위 없음 : 메뉴 항목
   - 하위 있음             : 접고 펼치는 묶음. 지금 화면이 안에 있거나 직접 누르면 펼친다
   1단계(대시보드 · 데이터표준 · 소스 보안 ...)는 굵은 제목 모양이고, 기본은 1단계만 보인다
   아이콘은 메뉴에 지정된 것만 그린다 (지금은 1단계만 지정) */
function MenuNode({ node, depth = 1 }) {
    // key : 화면을 옮길 때마다 바뀐다. 경로(pathname)로 기억하면 예전에 고정했던 화면으로 돌아왔을 때
    //       그 그룹이 다시 펼쳐진다 (예: 표준단어 관리에서 변경 이력을 펼쳤다가 이동 → 다시 표준단어 관리로 오면 변경 이력도 열림)
    const { pathname, key: locationKey } = useLocation();
    const [toggle, setToggle] = useState({ key: null, open: false });
    const chatPath = storeChat((state) => state.path);
    const children = (node.childrows || []).filter((c) => c.leftMenuYn === 'Y');
    const hasChildren = children.length > 0;

    if (node.menuUrl && !hasChildren) {
        return (
            <>
                <NavLink
                    to={node.menuUrl}
                    className={({ isActive }) => "nav-item" + (depth === 1 ? " nav-top" : "") + (isActive ? " active" : "")}
                >
                    <MenuIcon icon={node.icon}/> {node.menuNm}
                </NavLink>
                {node.menuUrl === chatPath && <ChatChannelNav />}
            </>
        );
    }

    if (hasChildren) {
        // 마우스를 올리면 잠깐 펼치고(CSS), 누르면 펼친 채로 고정한다 (다시 누르면 고정 해제)
        // 지금 화면이 들어 있는 그룹은 늘 펼쳐 두고 눌러도 닫지 않는다
        // 직접 고정한 상태는 그 화면에서만 유지하고, 다른 화면으로 가면 다시 현재 위치 기준으로 정한다
        const activeInside = containsPath(node, pathname);
        const pinned = toggle.key === locationKey && toggle.open;
        const open = activeInside || pinned;
        const press = () => {
            if (!activeInside) setToggle({ key: locationKey, open: !pinned });
        };
        return (
            <div className={"nav-group" + (depth === 1 ? " nav-top-group" : "") + (open ? " open" : "") + (activeInside ? " active-inside" : "")}>
                <div className={"nav-item nav-parent" + (depth === 1 ? " nav-top" : "")} role="button" tabIndex={0} aria-expanded={open}
                     onClick={press}
                     onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), press())}>
                    <MenuIcon icon={node.icon}/> {node.menuNm}
                    <span className="arrow">›</span>
                </div>
                <div className="nav-sub">
                    {children.map((child) => (
                        <MenuNode key={child.menuId} node={child} depth={depth + 1} />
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
