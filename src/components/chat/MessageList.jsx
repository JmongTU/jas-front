import ChatCard from "@/components/chat/ChatCard.jsx";
import { formatDay, formatTime, parseCard, sameDay } from "@/js/chat-util.js";

const GROUP_MINUTES = 5;

/* 메시지 영역 : 작성자 · 시간 순, 표준봇 응답은 BOT 배지 + 카드 */
export default function MessageList({
    listRef, messages, userId, isManager, isSysAdmin, typing, hasMore, loadingMore, highlightId,
    onScroll, onLoadMore, onCardAction, onPin, onDelete,
}) {
    return (
        <div className="chat-messages" ref={listRef} onScroll={onScroll}>
            {hasMore && (
                <button type="button" className="chat-more" onClick={onLoadMore} disabled={loadingMore}>
                    {loadingMore ? "불러오는 중…" : "이전 메시지 더 보기"}
                </button>
            )}

            {messages.length === 0 && (
                <div className="chat-empty">
                    아직 메시지가 없습니다.<br />
                    아래 명령어 칩(/조회 · /신청 · /검증 · /승인)으로 표준봇을 사용해 보세요.
                </div>
            )}

            {messages.map((message, index) => {
                const prev = messages[index - 1];
                const newDay = !prev || !sameDay(prev.crtDt, message.crtDt);
                return (
                    <div key={message.msgId}>
                        {newDay && <div className="chat-day">{formatDay(message.crtDt)}</div>}
                        <MessageItem
                            message={message}
                            grouped={!newDay && isGrouped(prev, message)}
                            userId={userId}
                            isManager={isManager}
                            isSysAdmin={isSysAdmin}
                            highlight={highlightId === message.msgId}
                            onCardAction={onCardAction}
                            onPin={onPin}
                            onDelete={onDelete}
                        />
                    </div>
                );
            })}

            {typing && (
                <div className="chat-typing" role="status">
                    <span className="chat-typing-dots"><span></span><span></span><span></span></span>
                    표준봇이 응답을 준비하고 있습니다
                </div>
            )}
        </div>
    );
}

function MessageItem({ message, grouped, userId, isManager, isSysAdmin, highlight, onCardAction, onPin, onDelete }) {
    const isBot = message.msgSe === "BOT";
    const card = parseCard(message);
    const pinned = message.pinYn === "Y";

    return (
        <div
            id={`msg-${message.msgId}`}
            className={"chat-msg" + (isBot ? " bot" : "") + (grouped ? " grouped" : "") + (highlight ? " highlight" : "")}
        >
            {grouped
                ? <div className="chat-avatar-space"></div>
                : <div className="chat-avatar" aria-hidden="true">{isBot ? "봇" : (message.sndrNm || "?").substring(0, 1)}</div>}

            <div className="chat-msg-body">
                {!grouped && (
                    <div className="chat-msg-meta">
                        <span className="chat-msg-name">{message.sndrNm}</span>
                        {isBot && <span className="chat-bot-badge">BOT</span>}
                        <span className="chat-msg-time">{formatTime(message.crtDt)}</span>
                        {pinned && <span className="chat-msg-pin">· 고정됨</span>}
                    </div>
                )}
                {grouped && pinned && <div className="chat-msg-meta"><span className="chat-msg-pin">고정됨</span></div>}

                {message.msgCn && <div className="chat-msg-text">{renderText(message.msgCn)}</div>}
                {message.fileNm && <div className="chat-file">📎 {message.fileNm}</div>}
                {card && (
                    <ChatCard card={card} message={message} userId={userId} isManager={isManager} onAction={onCardAction} />
                )}
            </div>

            <div className="chat-msg-actions">
                <button type="button" onClick={() => onPin(message)}>{pinned ? "고정 해제" : "메시지 고정"}</button>
                {/* 삭제는 보낸 본인과 시스템 관리자에게만 보인다 (서버도 같은 기준으로 검사) */}
                {onDelete && (isSysAdmin || (!isBot && message.sndrId === userId)) && (
                    <button type="button" className="danger" onClick={() => onDelete(message)}>삭제</button>
                )}
            </div>
        </div>
    );
}

/** 같은 사람이 5분 안에 이어서 보낸 일반 메시지는 이름 · 아바타 생략 */
function isGrouped(prev, message) {
    if (!prev || prev.sndrId !== message.sndrId) return false;
    if (prev.cardData || message.cardData) return false;
    return new Date(message.crtDt) - new Date(prev.crtDt) < GROUP_MINUTES * 60 * 1000;
}

/** 맨 앞 /명령 과 @멘션 강조 */
function renderText(text) {
    return text.split(/(^\/\S+|@\S+)/g).map((part, index) => {
        if (index > 0 && part.startsWith("@")) return <span key={index} className="chat-mention">{part}</span>;
        if (part.startsWith("/") && index === 1) return <span key={index} className="chat-cmd">{part}</span>;
        return part;
    });
}
