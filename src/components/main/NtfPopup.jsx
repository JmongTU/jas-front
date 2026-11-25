import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import { Modal } from "@/components/chat/ChatModals.jsx";
import { NTF_TYPES, ntfTypeOf, openNtf, publishUnread } from "@/js/ntf.js";

/* 알림 팝업 (UID_DST_NTF_001) : 헤더 종 버튼을 누르면 화면 위에 뜬다
   - 탭 : 전체 / 미읽음 / 알림 설정
   - 알림을 누르면 읽음 처리, [이동]은 읽음 처리 후 관련 프로젝트 · 화면으로 가면서 팝업을 닫는다
   - 내 모든 프로젝트의 알림을 최근 순으로 최대 1,000건까지 받아 20건씩 더 보여 준다 */
const TABS = [
    { id: 'all', label: '전체' },
    { id: 'unread', label: '미읽음' },
    { id: 'set', label: '알림 설정' },
];
const PAGE = 20;

/* arrived : 팝업이 열려 있는 동안 새 알림이 올 때마다 바뀌는 값 (바뀌면 목록을 다시 받는다) */
export default function NtfPopup({ unread, arrived, onClose }) {
    const navigate = useNavigate();
    const [tab, setTab] = useState(unread > 0 ? 'unread' : 'all');
    const [ntfTy, setNtfTy] = useState('');
    const [list, setList] = useState(null);     // null : 불러오는 중
    const [shown, setShown] = useState(PAGE);
    const [reload, setReload] = useState(0);
    const isSet = tab === 'set';

    useEffect(() => {
        if (isSet) return undefined;
        let alive = true;
        apiCall.get('/ntf', { ntfTy, readYn: tab === 'unread' ? 'N' : '' }, (rows) => alive && setList(rows),
            (err) => { if (!alive) return; setList([]); alert(err?.message || '알림을 불러오지 못했습니다.'); });
        return () => { alive = false; };
    }, [isSet, tab, ntfTy, arrived, reload]);

    // 탭 · 유형을 바꾸면 처음부터 다시 보여 준다
    function changeTab(id) {
        if (id === tab) return;
        setTab(id);
        setList(null);
        setShown(PAGE);
    }

    function changeType(value) {
        setNtfTy(value);
        setList(null);
        setShown(PAGE);
    }

    // 읽은 알림은 미읽음 탭에서도 바로 빼지 않고 읽음 표시만 바꾼다 (다시 조회하면 빠진다)
    function markRead(row) {
        if (row.readYn === 'Y') return;
        apiCall.post('/ntf/read', { ntfSn: row.ntfSn }, (res) => {
            publishUnread(res.unreadCnt);
            setList((prev) => prev.map((r) => (r.ntfSn === row.ntfSn ? { ...r, readYn: 'Y' } : r)));
        }, () => {});
    }

    function move(row) {
        openNtf(row, navigate);
        onClose();
    }

    function readAll() {
        if (unread === 0) return;
        if (!confirm(ntfTy ? `'${ntfTypeOf(ntfTy).label}' 알림을 모두 읽음 처리할까요?` : '읽지 않은 알림을 모두 읽음 처리할까요?')) return;
        apiCall.post('/ntf/read-all', { ntfTy }, (res) => {
            publishUnread(res.unreadCnt);
            setReload((n) => n + 1);
        }, (err) => alert(err?.message || '읽음 처리하지 못했습니다.'));
    }

    return (
        <Modal
            title="알림"
            wide
            onClose={onClose}
            footer={!isSet && <>
                <span className="ntf-foot-info std-sub">알림을 누르면 읽음 처리되고, [이동]을 누르면 관련 화면으로 갑니다.</span>
                <button type="button" className="chat-btn" disabled={unread === 0} onClick={readAll}>모두 읽음 처리</button>
                <button type="button" className="chat-btn ghost" onClick={onClose}>닫기</button>
            </>}
        >
            <div className="ntf-pop-head">
                <div className="std-tabs" role="tablist">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab"
                                aria-selected={tab === t.id}
                                className={"std-tab" + (tab === t.id ? " active" : "")}
                                onClick={() => changeTab(t.id)}>
                            {t.label}
                            {t.id === 'unread' && unread > 0 && <span className="cnt">{unread}</span>}
                        </button>
                    ))}
                </div>
                {!isSet && (
                    <select className="form-select ntf-pop-type" value={ntfTy} onChange={(e) => changeType(e.target.value)} aria-label="알림 유형">
                        <option value="">전체 유형</option>
                        {NTF_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                )}
            </div>

            {isSet ? <NtfSetting/> : (
                <div className="ntf-pop-list">
                    {list == null && <p className="ntf-pop-empty">불러오는 중…</p>}
                    {list?.length === 0 && <p className="ntf-pop-empty">{tab === 'unread' ? '읽지 않은 알림이 없습니다.' : '알림이 없습니다.'}</p>}
                    {list?.slice(0, shown).map((row) => (
                        <div key={row.ntfSn} role="button" tabIndex={0}
                             className={"ntf-item" + (row.readYn === 'N' ? " unread" : "")}
                             onClick={() => markRead(row)}
                             onKeyDown={(e) => e.key === 'Enter' && markRead(row)}>
                            <span className={"ntf-dot" + (row.readYn === 'N' ? "" : " read")} aria-label={row.readYn === 'N' ? '읽지 않음' : '읽음'}/>
                            <div className="ntf-item-body">
                                <div className="ntf-item-title">
                                    <span className={`std-badge ${ntfTypeOf(row.ntfTy).tone}`}>{ntfTypeOf(row.ntfTy).label}</span>
                                    {row.ntfTtl}
                                </div>
                                {row.ntfCn && <div className="ntf-item-cn">{row.ntfCn}</div>}
                                <div className="std-sub">{row.projectNm || '-'} · {row.crtDt}</div>
                            </div>
                            {row.linkUrl && (
                                <button type="button" className="chat-btn" onClick={(e) => { e.stopPropagation(); move(row); }}>이동</button>
                            )}
                        </div>
                    ))}
                    {list && list.length > shown && (
                        <button type="button" className="chat-btn ntf-more" onClick={() => setShown((n) => n + PAGE)}>
                            더 보기 ({shown} / {list.length})
                        </button>
                    )}
                </div>
            )}
        </Modal>
    );
}

/* ───────── 알림 설정 : 유형별 수신 여부 ───────── */
const DESC = {
    APRV_REQ: '내가 표준관리자인 프로젝트에 신청이 접수되거나, 승인 대기 3일 · 7일이 지났을 때',
    APPROVED: '내 신청이 승인 · 부분승인되었을 때',
    REJECTED: '내 신청이 반려되었을 때',
    STD_CHG: '내가 속한 프로젝트의 표준사전에 승인된 표준이 반영되었을 때',
    VERIFY: '채팅에서 요청한 표준용어 검증이 끝났을 때',
};

function NtfSetting() {
    const [rows, setRows] = useState([]);
    const [saved, setSaved] = useState('[]');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        apiCall.get('/ntf/set', {}, (list) => {
            setRows(list);
            setSaved(JSON.stringify(list));
        }, (err) => alert(err?.message || '알림 설정을 불러오지 못했습니다.'));
    }, []);

    const dirty = JSON.stringify(rows) !== saved;

    function save() {
        setSaving(true);
        apiCall.post('/ntf/set', { items: rows }, (list) => {
            setSaving(false);
            setRows(list);
            setSaved(JSON.stringify(list));
            alert('알림 설정을 저장했습니다.');
        }, (err) => {
            setSaving(false);
            alert(err?.message || '저장하지 못했습니다.');
        });
    }

    return (
        <div className="ntf-setting">
            <table className="board-table">
                <thead><tr><th>알림 유형</th><th>받는 경우</th><th className="center">받기</th></tr></thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.ntfTy}>
                            <td><span className={`std-badge ${ntfTypeOf(r.ntfTy).tone}`}>{ntfTypeOf(r.ntfTy).label}</span></td>
                            <td>{DESC[r.ntfTy]}</td>
                            <td className="center">
                                <input type="checkbox" checked={r.rcvYn === 'Y'} aria-label={`${ntfTypeOf(r.ntfTy).label} 알림 받기`}
                                       onChange={(e) => setRows((prev) => prev.map((x) => x.ntfTy === r.ntfTy ? { ...x, rcvYn: e.target.checked ? 'Y' : 'N' } : x))}/>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="ntf-setting-foot">
                <span className="std-sub">받지 않기로 한 유형은 이후 알림이 만들어지지 않습니다. 이미 받은 알림은 그대로 남습니다.</span>
                <button type="button" className="chat-btn primary" disabled={!dirty || saving} onClick={save}>{saving ? '저장 중…' : '설정 저장'}</button>
            </div>
        </div>
    );
}
