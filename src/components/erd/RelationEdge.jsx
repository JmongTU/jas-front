import { BaseEdge, EdgeLabelRenderer, Position, getSmoothStepPath } from "@xyflow/react";
import { useErd } from "@/components/erd/ErdContext.jsx";

/**
 * 관계선 : 직각으로 꺾이는 선 + 양 끝의 Crow's Foot(새발) 표기
 *   부모 쪽 : 필수 1 → ||   /  선택(parentOptional) → |○
 *   자식 쪽 : 1:1 → ||  /  1:N → |<  /  N:M 은 양쪽 모두 |<
 *   식별 관계 = 실선, 비식별 관계 = 점선
 *
 *   선 어디든 잡고 끌면 가까운 쪽 끝이 따라와서 다른 연결점/테이블로 옮길 수 있다 (ErdEditor 의 startRelationDrag)
 */

// (x, y) = 선이 테이블 가장자리에 닿는 점, position = 그 점이 있는 테이블의 면 (Left 면이면 선은 왼쪽으로 뻗는다)
function EndMark({ x, y, position, many, optional }) {
    const dir = position === Position.Left ? -1 : 1;
    const at = (d) => x + dir * d;
    const bar = (d) => <line key={d} x1={at(d)} y1={y - 6} x2={at(d)} y2={y + 6} />;

    if (many) {
        return (
            <g>
                <path d={`M ${at(14)} ${y} L ${x} ${y - 7} M ${at(14)} ${y} L ${x} ${y} M ${at(14)} ${y} L ${x} ${y + 7}`} />
                {bar(19)}
            </g>
        );
    }

    return (
        <g>
            {bar(8)}
            {optional ? <circle cx={at(18)} cy={y} r={4} fill="#fcfcfa" /> : bar(14)}
        </g>
    );
}

export default function RelationEdge({
    id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected,
}) {
    const { startRelationDrag, linkDragEdgeId } = useErd();
    const [path, labelX, labelY] = getSmoothStepPath({
        sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 8, offset: 40,
    });

    const stroke = selected ? '#5E8A2A' : '#6f7367';
    const parentMany = data.cardinality === 'N:M';
    const childMany = data.cardinality !== '1:1';
    const dragging = linkDragEdgeId === id;

    return (
        // nopan : 선을 잡고 끌 때 캔버스가 같이 움직이지 않게 한다
        <g className="nopan" opacity={dragging ? 0.3 : 1} onPointerDown={(e) => startRelationDrag(id, e)}>
            <BaseEdge
                id={id}
                path={path}
                interactionWidth={24}
                style={{
                    stroke,
                    strokeWidth: selected ? 2.4 : 1.6,
                    strokeDasharray: data.identifying ? undefined : '7 5',
                }}
            />
            <g stroke={stroke} strokeWidth={selected ? 2.4 : 1.6} fill="none" pointerEvents="none">
                <EndMark x={sourceX} y={sourceY} position={sourcePosition} many={parentMany} optional={data.parentOptional} />
                <EndMark x={targetX} y={targetY} position={targetPosition} many={childMany} optional={false} />
            </g>
            {selected && (
                // 선택한 관계선은 양 끝에 점을 보여서 끌 수 있다는 것을 알려 준다
                <g fill="rgba(151, 196, 89, 0.35)" stroke="#5E8A2A" strokeWidth={1.5} pointerEvents="none">
                    <circle cx={sourceX} cy={sourceY} r={6} />
                    <circle cx={targetX} cy={targetY} r={6} />
                </g>
            )}
            <EdgeLabelRenderer>
                <div
                    className={"erd-edge-label nodrag nopan" + (selected ? " selected" : "")}
                    style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
                >
                    {data.cardinality}
                </div>
            </EdgeLabelRenderer>
        </g>
    );
}
