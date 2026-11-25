import { CHANNEL_GUIDE, messageSummary } from "@/js/chat-util.js";

/* 우측 정보 패널 : 채널 유형별 안내 + 채널 정보(참여자 · 연관 프로젝트 · 핀 메시지 · 생성일) */
export default function InfoPanel({ channel, info, onMoveMessage }) {
    if (!channel) return null;

    const guide = CHANNEL_GUIDE[channel.channelSe];
    const isDm = channel.channelSe === "DM";
    const pin = info?.pinList?.[0];
    const managers = info?.managers || [];

    return (
        <aside className="chat-info" aria-label="채널 정보">
            {guide && (
                <section>
                    <h4>{guide.title}</h4>
                    <dl>
                        {guide.rows.map(([label, value]) => (
                            <div className="chat-info-row" key={label}>
                                <dt>{label}</dt>
                                <dd>{value}</dd>
                            </div>
                        ))}
                        {channel.channelSe === "APPROVAL" && (
                            <div className="chat-info-row">
                                <dt>승인자</dt>
                                <dd>{managers.length > 0 ? managers.map((m) => m.userNm).join(", ") : "미지정 (프로젝트에 시스템 관리자 · 표준관리자 없음)"}</dd>
                            </div>
                        )}
                    </dl>
                </section>
            )}

            {!isDm && (
                <section>
                    <h4>채널 정보</h4>
                    <dl>
                        <div className="chat-info-row">
                            <dt>참여자</dt>
                            <dd>{info ? `표준관리자 ${info.mngrCnt ?? 0}명 · 요청자 ${info.rqstrCnt ?? 0}명` : "-"}</dd>
                        </div>
                        <div className="chat-info-row">
                            <dt>연관 프로젝트</dt>
                            <dd>{info?.projNm || "-"}</dd>
                        </div>
                        <div className="chat-info-row">
                            <dt>핀 메시지</dt>
                            <dd>
                                {pin
                                    ? <button type="button" className="chat-info-link" onClick={() => onMoveMessage(pin.msgId)}>
                                        {messageSummary(pin, 40)}
                                    </button>
                                    : "없음"}
                            </dd>
                        </div>
                        <div className="chat-info-row">
                            <dt>생성일</dt>
                            <dd>{info?.crtDt || "-"}</dd>
                        </div>
                    </dl>
                </section>
            )}
        </aside>
    );
}
