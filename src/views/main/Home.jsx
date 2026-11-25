import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js";
import storeProject from "@/js/store/store-project.js";
import storeMenu from "@/js/store/store-menu.js";
import { ntfTypeOf, openNtf, onUnread } from "@/js/ntf.js";
import { ChgTyBadge, PrcsBadge } from "@/components/std/HistBadge.jsx";
import { scanSttsLabel } from "@/js/secure.js";

/**
 * 대시보드 : GET /api/dashboard
 *   - 내 알림 (프로젝트와 상관없이)
 *   - 선택한 프로젝트 : 자체 표준 건수 · 신청 · 최근 7일 표준 변경 · 최근 변경 · 최근 보안 점검
 *   카드 · 목록을 누르면 관련 화면으로 간다 (내 메뉴에 있는 화면만)
 */
const PATH = {
    word: '/std/WordManage',
    chat: '/chat/ChatRoom',
    hist: '/hist/ChgHist',
    histDetail: '/hist/ChgHistDetail',
    prcs: '/hist/PrcsHist',
    scan: '/secure/SecureCoding',
    scanResult: '/secure/ScanResult',
};
const DOW = ['', '월', '화', '수', '목', '금', '토', '일'];

export default function Home() {
    const navigate = useNavigate();
    const projectId = storeProject.useSelectedProjectId();
    const projectList = storeProject.useProjectList();
    const menuList = storeMenu.getMenuList();
    const userNm = storeSession.getUseInfo().userNm || '사용자';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    const project = projectList.find((p) => String(p.projectId) === String(projectId));
    const canGo = (path) => menuList.some((m) => m.menuUrl === path);
    const go = (path, state) => canGo(path) && navigate(path, state ? { state } : undefined);

    function load() {
        apiCall.get('/dashboard', {},
            (res) => { setData(res); setError(''); },
            (err) => setError(err?.message || '대시보드를 불러오지 못했습니다.'));
    }

    // 프로젝트를 바꾸면 다시 조회, 새 알림이 오면(미읽음 수 변경) 알림 목록도 갱신
    useEffect(load, [projectId]);
    useEffect(() => onUnread(() => load()), [projectId]);

    const hasProject = data?.projectYn === 'Y';
    const std = data?.stdCnt ?? {};
    const req = data?.reqSummary ?? {};
    const scan = data?.latestScan;
    const daily = data?.dailyChgList ?? [];
    const weekChg = daily.reduce((sum, d) => sum + Number(d.chgCnt || 0), 0);
    const todayChg = Number(daily[daily.length - 1]?.chgCnt || 0);
    const maxChg = Math.max(1, ...daily.map((d) => Number(d.chgCnt || 0)));
    const manager = data?.managerYn === 'Y';

    return (
        <div className="content dash">
            <div className="greet">
                <h1>안녕하세요, {userNm}님 👋</h1>
                <p>
                    {project
                        ? <><b>{project.projectNm}</b> 프로젝트의 표준 · 신청 · 보안 점검 현황입니다.</>
                        : '상단에서 프로젝트를 선택하면 프로젝트별 현황이 표시됩니다.'}
                </p>
            </div>

            {error && <div className="dash-error">{error}</div>}

            {/* ───────── 요약 카드 ───────── */}
            <div className="stats">
                <StatCard ic="📘" label="자체 표준 단어" num={hasProject ? std.wordCnt : '-'}
                          sub={hasProject ? `용어 ${std.termCnt ?? 0} · 도메인 ${std.dmnCnt ?? 0}` : ''}
                          onClick={canGo(PATH.word) && hasProject ? () => go(PATH.word) : null}/>
                <StatCard ic="⏳" label="승인 대기 신청" num={hasProject ? req.waitCnt : '-'}
                          sub={hasProject ? (Number(req.overdueCnt) > 0 ? `3일 넘은 대기 ${req.overdueCnt}건` : '오래된 대기 없음') : ''}
                          warn={Number(req.overdueCnt) > 0}
                          onClick={canGo(PATH.chat) && hasProject ? () => go(PATH.chat) : null}/>
                <StatCard ic="📝" label="최근 7일 표준 변경" num={hasProject ? weekChg : '-'}
                          sub={hasProject ? `오늘 ${todayChg}건` : ''}
                          onClick={canGo(PATH.hist) && hasProject ? () => go(PATH.hist) : null}/>
                <StatCard ic="🛡️" label="즉시 수정 보안 약점" num={hasProject ? (scan ? scan.fixCnt : '-') : '-'}
                          sub={hasProject ? (scan ? `최근 점검 ${scanSttsLabel(scan.sttsCd)} · 검토 ${scan.reviewCnt ?? 0}건` : '점검 이력 없음') : ''}
                          warn={Number(scan?.fixCnt) > 0}
                          onClick={canGo(PATH.scan) && hasProject ? () => go(scan && canGo(PATH.scanResult) ? PATH.scanResult : PATH.scan) : null}/>
            </div>

            <div className="grid2">
                {/* ───────── 최근 7일 표준 변경 ───────── */}
                <div className="card">
                    <div className="panel-head">
                        <h3>최근 7일 표준 변경</h3>
                        {canGo(PATH.hist) && hasProject && <a href="#none" onClick={(e) => { e.preventDefault(); go(PATH.hist); }}>변경 이력 보기</a>}
                    </div>
                    {!hasProject ? <Empty text="프로젝트를 선택해 주세요."/> : (
                        <div className="chart">
                            {daily.map((d, i) => {
                                const cnt = Number(d.chgCnt || 0);
                                return (
                                    <div className="bar-col" key={d.dt}
                                         title={`${d.dt} : ${cnt}건 (단어 ${d.wordCnt} · 용어 ${d.termCnt} · 도메인 ${d.dmnCnt})`}>
                                        <span className="bar-val">{cnt}</span>
                                        <div className={`bar${i === daily.length - 1 ? ' hi' : ''}`}
                                             style={{ height: `${Math.max(3, (cnt / maxChg) * 72)}%` }}/>
                                        <span className="bar-lbl">{DOW[d.dow]} {d.dt.slice(5).replace('-', '/')}</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* ───────── 내 알림 ───────── */}
                <div className="card">
                    <div className="panel-head">
                        <h3>내 알림 {Number(data?.unreadCnt) > 0 && <span className="dash-count">{data.unreadCnt}</span>}</h3>
                    </div>
                    {(data?.ntfList ?? []).length === 0 ? <Empty text="받은 알림이 없습니다."/> : (
                        <div className="activity">
                            {data.ntfList.map((n) => {
                                const ty = ntfTypeOf(n.ntfTy);
                                return (
                                    <div className={`act-item dash-click${n.readYn === 'N' ? ' unread' : ''}`} key={n.ntfSn}
                                         onClick={() => openNtf(n, navigate, load)}>
                                        <span className={`std-badge ${ty.tone}`}>{ty.label}</span>
                                        <div className="dash-grow">
                                            <div className="act-txt">{n.ntfTtl}</div>
                                            <div className="act-time">{n.projectNm ? `${n.projectNm} · ` : ''}{n.crtDt}</div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {hasProject && (
                <div className="grid2 mt16">
                    {/* ───────── 최근 표준 변경 ───────── */}
                    <div className="card">
                        <div className="panel-head">
                            <h3>최근 표준 변경</h3>
                        </div>
                        {(data.histList ?? []).length === 0 ? <Empty text="확정된 표준 변경이 없습니다."/> : (
                            <div className="activity">
                                {data.histList.map((h) => (
                                    <div className={`act-item${canGo(PATH.histDetail) ? ' dash-click' : ''}`} key={h.histNo}
                                         onClick={() => go(PATH.histDetail, { histNo: h.histNo })}>
                                        <ChgTyBadge chgTy={h.chgTy}/>
                                        <div className="dash-grow">
                                            <div className="act-txt"><b>{h.stdNm}</b> <span className="std-abbr">{h.stdAbbr}</span></div>
                                            <div className="act-time">{h.stdSeNm} · {h.chgrNm} · {h.aplcnDt}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* ───────── 승인 대기 (표준관리자) / 내 신청 ───────── */}
                    <div className="card">
                        <div className="panel-head">
                            <h3>{manager ? '승인 대기 신청' : '내 신청'}</h3>
                            {canGo(PATH.prcs) && <a href="#none" onClick={(e) => { e.preventDefault(); go(PATH.prcs); }}>처리 이력</a>}
                        </div>
                        {!manager && (
                            <div className="dash-req-sum">
                                대기 <b>{req.myWaitCnt ?? 0}</b> · 최근 30일 승인 <b>{req.myAprvCnt ?? 0}</b> · 반려 <b>{req.myRjctCnt ?? 0}</b>
                            </div>
                        )}
                        {(data.reqList ?? []).length === 0
                            ? <Empty text={manager ? '승인을 기다리는 신청이 없습니다.' : '신청한 표준이 없습니다. 채팅 표준봇에서 /신청 으로 신청할 수 있습니다.'}/>
                            : (
                                <div className="activity">
                                    {data.reqList.map((r) => (
                                        <div className={`act-item${canGo(PATH.chat) ? ' dash-click' : ''}`} key={r.reqSn}
                                             onClick={() => go(PATH.chat)}>
                                            <PrcsBadge sttsCd={r.sttsCd}/>
                                            <div className="dash-grow">
                                                <div className="act-txt"><b>{r.reqNo || `#${r.reqSn}`}</b> {r.reqCn}</div>
                                                <div className="act-time">
                                                    {r.reqUserNm} · 항목 {r.itemCnt}건 · {r.prcsDt || r.submitDt}
                                                    {r.waitDays != null && Number(r.waitDays) > 0 && (
                                                        <span className={Number(r.waitDays) >= 3 ? 'dash-late' : ''}> · {r.waitDays}일째 대기</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                    </div>
                </div>
            )}
        </div>
    );
}

function StatCard({ ic, label, num, sub, warn, onClick }) {
    return (
        <div className={`card${onClick ? ' dash-click' : ''}`} onClick={onClick ?? undefined}>
            <div className="stat-top">
                <div className="stat-ic">{ic}</div>
                {sub && <span className={`stat-trend${warn ? ' down' : ''}`}>{sub}</span>}
            </div>
            <div className="stat-num">{num ?? 0}</div>
            <div className="stat-label">{label}</div>
        </div>
    );
}

function Empty({ text }) {
    return <div className="dash-empty">{text}</div>;
}
