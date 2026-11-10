/**
 * 커밋 그래프 배치 (IntelliJ / git log --graph 처럼 커밋을 점으로, 브랜치 갈래를 세로 줄(레인)로 그린다)
 *
 * 입력 : commits = [{ historyId, parentId, mergeParentId, version, ... }]  (version = 커밋 번호, 부모는 항상 자식보다 번호가 작다)
 * 출력 : { rows, laneCount }
 *   rows[i] = 위에서부터 한 줄씩 { commit, col, color,
 *     incoming   : [{ from, color }]   위쪽에서 이 커밋으로 들어오는 줄 (from = 레인 번호)
 *     passThrough: [{ lane, color }]   이 줄을 그냥 지나가는 줄
 *     outgoing   : [{ to, color }]     이 커밋에서 아래쪽 부모로 나가는 줄 (첫 번째 부모, 머지 커밋이면 두 번째 부모)
 *   }
 *
 * 번호가 큰(최신) 커밋부터 내려오면서 "다음에 나올 커밋"을 레인마다 하나씩 기억한다.
 */

export const GRAPH_COLORS = ['#5E8A2A', '#4A78B8', '#D9822B', '#B0564A', '#8E6BBF', '#2F9E92', '#B8860B'];

export function layoutCommits(commits) {
    const sorted = [...commits].sort((a, b) => b.version - a.version);
    const ids = new Set(sorted.map((c) => c.historyId));

    let lanes = [];          // lanes[i] = { id: 이 레인이 기다리는 커밋, color } | null
    let colorNo = 0;
    let maxLanes = 1;
    const nextColor = () => GRAPH_COLORS[colorNo++ % GRAPH_COLORS.length];
    const freeLane = () => {
        const free = lanes.indexOf(null);
        if (free >= 0) return free;
        lanes.push(null);
        return lanes.length - 1;
    };

    const rows = sorted.map((commit) => {
        const before = lanes.map((lane) => (lane ? { ...lane } : null));

        // 이 커밋을 기다리던 레인들 (갈라졌던 브랜치가 여기서 다시 만나면 둘 이상)
        const waiting = [];
        lanes.forEach((lane, i) => { if (lane && lane.id === commit.historyId) waiting.push(i); });

        let col;
        let color;
        if (waiting.length > 0) {
            col = waiting[0];
            color = lanes[col].color;
        } else {
            col = freeLane();       // 아무도 기다리지 않는 커밋 = 어떤 브랜치의 맨 끝
            color = nextColor();
        }
        waiting.forEach((i) => { lanes[i] = null; });

        const parents = [commit.parentId, commit.mergeParentId].filter((id) => id && ids.has(id));
        const outgoing = [];
        if (parents[0]) {
            lanes[col] = { id: parents[0], color };
            outgoing.push({ to: col, color });
        }
        if (parents[1]) {
            // 머지로 들어온 쪽 : 이미 그 부모를 기다리는 레인이 있으면 거기로, 없으면 새 레인
            let lane = lanes.findIndex((l, i) => i !== col && l && l.id === parents[1]);
            if (lane < 0) {
                lane = freeLane();
                lanes[lane] = { id: parents[1], color: nextColor() };
            }
            outgoing.push({ to: lane, color: lanes[lane].color });
        }

        while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();
        maxLanes = Math.max(maxLanes, before.length, lanes.length, col + 1, ...outgoing.map((o) => o.to + 1));

        return {
            commit,
            col,
            color,
            incoming: waiting.map((i) => ({ from: i, color: before[i].color })),
            passThrough: before
                .map((lane, i) => (lane && !waiting.includes(i) ? { lane: i, color: lane.color } : null))
                .filter(Boolean),
            outgoing,
        };
    });

    return { rows, laneCount: maxLanes };
}
