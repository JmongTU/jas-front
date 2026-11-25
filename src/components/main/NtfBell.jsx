import { useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js";
import { connectNtf, onUnread, publishUnread, ntfTypeOf } from "@/js/ntf.js";
import NtfPopup from "@/components/main/NtfPopup.jsx";

/* 헤더 종 버튼 (UID_DST_NTF_001)
   - 읽지 않은 알림이 있을 때만 숫자 배지를 단다
   - 처음 그릴 때 미읽음 수를 받고, 이후에는 /topic/ntf/{userId} 실시간 알림과 팝업의 읽음 처리로 갱신한다
   - 새 알림이 오면 잠깐 알림 제목을 보여 준다. 종이나 그 안내를 누르면 알림 팝업이 화면 위에 뜬다 (메뉴 화면 아님) */
export default function NtfBell() {
    const [unread, setUnread] = useState(0);
    const [toast, setToast] = useState(null);
    const [open, setOpen] = useState(false);
    const [arrived, setArrived] = useState(0);   // 새 알림이 올 때마다 1 씩 (열린 팝업이 목록을 다시 받는다)
    const userId = storeSession.getUserId();

    useEffect(() => {
        if (!userId) return undefined;
        apiCall.get('/ntf/unread', {}, (res) => setUnread(res.unreadCnt ?? 0), () => {});
        const offUnread = onUnread((cnt) => setUnread(cnt ?? 0));
        let timer;
        const disconnect = connectNtf((event) => {
            if (event.eventType !== 'NTF') return;
            publishUnread(event.unreadCnt);
            setArrived((n) => n + 1);
            setToast(event.ntf);
            clearTimeout(timer);
            timer = setTimeout(() => setToast(null), 5000);
        });
        return () => {
            offUnread();
            disconnect();
            clearTimeout(timer);
        };
    }, [userId]);

    if (!userId) {
        return null;
    }

    // 다른 창에서 읽었을 수도 있으니 열 때 미읽음 수를 다시 받는다
    function openPopup() {
        apiCall.get('/ntf/unread', {}, (res) => publishUnread(res.unreadCnt ?? 0), () => {});
        setToast(null);
        setOpen(true);
    }

    return (
        <div className="ntf-bell">
            <button className="icon-btn" title={unread > 0 ? `읽지 않은 알림 ${unread}건` : '알림'}
                    aria-label={`알림${unread > 0 ? `, 읽지 않은 알림 ${unread}건` : ''}`}
                    aria-haspopup="dialog"
                    onClick={openPopup}>
                🔔
                {unread > 0 && <span className="ntf-badge">{unread > 99 ? '99+' : unread}</span>}
            </button>
            {toast && !open && (
                <button type="button" className="ntf-toast" onClick={openPopup}>
                    <span className={`std-badge ${ntfTypeOf(toast.ntfTy).tone}`}>{ntfTypeOf(toast.ntfTy).label}</span>
                    <span className="ntf-toast-title">{toast.ntfTtl}</span>
                    {toast.ntfCn && <span className="std-sub">{toast.ntfCn}</span>}
                </button>
            )}
            {open && <NtfPopup unread={unread} arrived={arrived} onClose={() => setOpen(false)}/>}
        </div>
    );
}
