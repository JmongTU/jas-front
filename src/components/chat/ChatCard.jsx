/**
 * 표준봇 카드 : {title, rows: [{label, value, tone}], buttons: [{label, action, ...}], statusText, statusTone, data}
 * 버튼 처리는 onAction(button, message, card) 으로 넘긴다.
 *  - auth: 'MANAGER' → 표준관리자만 활성화
 *  - owner: userId   → 신청자만 활성화
 */
export default function ChatCard({ card, message, userId, isManager, onAction }) {
    const rows = card.rows || [];
    const buttons = card.buttons || [];

    function disabledReason(button) {
        if (button.auth === "MANAGER" && !isManager) return "승인 권한자만 처리할 수 있습니다.";
        if (button.owner && button.owner !== userId) return "신청자만 처리할 수 있습니다.";
        return null;
    }

    return (
        <div className="chat-card">
            {card.title && <div className="chat-card-title">{card.title}</div>}

            {rows.length > 0 && (
                <dl className="chat-card-rows">
                    {rows.map((row, index) => (
                        <div className="chat-card-row" key={index}>
                            <dt>{row.label}</dt>
                            <dd className={row.tone ? `tone-${row.tone}` : undefined}>{row.value}</dd>
                        </div>
                    ))}
                </dl>
            )}

            {card.statusText && (
                <div className={`chat-card-status tone-${card.statusTone || "muted"}`}>{card.statusText}</div>
            )}

            {buttons.length > 0 && (
                <div className="chat-card-buttons">
                    {buttons.map((button, index) => {
                        const reason = disabledReason(button);
                        return (
                            <button
                                key={index}
                                type="button"
                                className={"chat-btn" + (button.primary ? " primary" : "") + (button.danger ? " danger" : "")}
                                disabled={!!reason}
                                title={reason || undefined}
                                onClick={() => onAction(button, message, card)}
                            >
                                {button.label}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
