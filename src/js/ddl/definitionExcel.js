/**
 * 테이블 정의서 / 컬럼 정의서 엑셀(.xlsx) 만들기
 *   exceljs 는 크기가 커서 버튼을 눌렀을 때만 불러온다.
 *   제목(프로젝트 · 브랜치 · 출력일시) 아래에 머리글 + 내용을 넣고, 머리글을 고정 / 필터를 걸어 둔다.
 */

const HEAD_FILL = 'FFE7F0D4';    // 연두 머리글
const BORDER = { style: 'thin', color: { argb: 'FFC9CCC2' } };

const pad2 = (n) => String(n).padStart(2, '0');
export function fileStamp(date = new Date()) {
    return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}_${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

export function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (text) => String(text ?? '').replace(/[\\/:*?"<>|\s]+/g, '_');

/**
 * @param sheetName  시트 이름 (엑셀 시트 이름은 31자 이하)
 * @param title      맨 위 제목
 * @param meta       제목 아래 한 줄 설명
 * @param columns    [{ header, key, width, align }]
 * @param rows       [{ [key]: 값 }]
 */
async function buildWorkbook({ sheetName, title, meta, columns, rows }) {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'JAS';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(sheetName.slice(0, 31), { views: [{ state: 'frozen', ySplit: 4 }] });
    sheet.columns = columns.map((c) => ({ key: c.key, width: c.width ?? 16 }));

    // 제목 / 설명
    sheet.mergeCells(1, 1, 1, columns.length);
    sheet.getCell(1, 1).value = title;
    sheet.getCell(1, 1).font = { bold: true, size: 16 };
    sheet.mergeCells(2, 1, 2, columns.length);
    sheet.getCell(2, 1).value = meta;
    sheet.getCell(2, 1).font = { size: 10, color: { argb: 'FF6F7367' } };

    // 머리글 (4행)
    const headerRow = sheet.getRow(4);
    columns.forEach((c, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = c.header;
        cell.font = { bold: true };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD_FILL } };
        cell.border = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
    });
    headerRow.height = 22;

    // 내용
    rows.forEach((row, index) => {
        const excelRow = sheet.getRow(5 + index);
        columns.forEach((c, i) => {
            const cell = excelRow.getCell(i + 1);
            cell.value = row[c.key] ?? '';
            cell.alignment = { vertical: 'middle', horizontal: c.align ?? 'left', wrapText: true };
            cell.border = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
        });
    });

    sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: columns.length } };

    const buffer = await workbook.xlsx.writeBuffer();
    return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const metaLine = ({ projectNm, branchNm }) => `프로젝트 ${projectNm || '-'}  ·  브랜치 ${branchNm || '-'}  ·  출력 ${new Date().toLocaleString('ko-KR')}`;

// 테이블 정의서 : tableRows = DdlManage 의 테이블 목록 행
export async function downloadTableDefinition({ rows, projectNm, branchNm }) {
    const blob = await buildWorkbook({
        sheetName: '테이블 정의서',
        title: '테이블 정의서',
        meta: metaLine({ projectNm, branchNm }),
        columns: [
            { header: 'No', key: 'no', width: 6, align: 'center' },
            { header: '주제 영역', key: 'subjectNm', width: 18 },
            { header: '테이블명(물리)', key: 'tableNm', width: 26 },
            { header: '테이블명(논리)', key: 'tableLgcNm', width: 24 },
            { header: '설명', key: 'tableDc', width: 36 },
            { header: 'PK', key: 'pkColumns', width: 26 },
            { header: '컬럼 수', key: 'columnCnt', width: 9, align: 'center' },
            { header: '부모 테이블', key: 'parents', width: 28 },
            { header: '자식 테이블', key: 'children', width: 28 },
        ],
        rows: rows.map((r, i) => ({
            no: i + 1,
            subjectNm: r.subjectNm,
            tableNm: r.tableNm,
            tableLgcNm: r.tableLgcNm,
            tableDc: r.tableDc,
            pkColumns: r.pkColumns,
            columnCnt: r.columnCnt,
            parents: r.parents.join(', '),
            children: r.children.join(', '),
        })),
    });
    downloadBlob(blob, `테이블정의서_${safeName(projectNm)}_${safeName(branchNm)}_${fileStamp()}.xlsx`);
}

// 컬럼 정의서 : columnRows = DdlManage 의 컬럼 목록 행
export async function downloadColumnDefinition({ rows, projectNm, branchNm }) {
    const mark = (flag) => (flag ? 'Y' : '');
    const blob = await buildWorkbook({
        sheetName: '컬럼 정의서',
        title: '컬럼 정의서',
        meta: metaLine({ projectNm, branchNm }),
        columns: [
            { header: '테이블명(물리)', key: 'tableNm', width: 26 },
            { header: '테이블명(논리)', key: 'tableLgcNm', width: 22 },
            { header: 'No', key: 'no', width: 6, align: 'center' },
            { header: '컬럼명(물리)', key: 'columnNm', width: 26 },
            { header: '컬럼명(논리)', key: 'columnLgcNm', width: 24 },
            { header: '데이터 타입', key: 'dataType', width: 16 },
            { header: '길이', key: 'dataLen', width: 9, align: 'center' },
            { header: 'PK', key: 'pk', width: 6, align: 'center' },
            { header: 'FK', key: 'fk', width: 6, align: 'center' },
            { header: 'NN', key: 'nn', width: 6, align: 'center' },
            { header: 'UQ', key: 'uq', width: 6, align: 'center' },
            { header: 'AI', key: 'ai', width: 6, align: 'center' },
            { header: '기본값', key: 'defaultVal', width: 20 },
            { header: '설명', key: 'columnDc', width: 30 },
        ],
        rows: rows.map((r) => ({
            tableNm: r.tableNm,
            tableLgcNm: r.tableLgcNm,
            no: r.no,
            columnNm: r.columnNm,
            columnLgcNm: r.columnLgcNm,
            dataType: r.dataType,
            dataLen: r.dataLen,
            pk: mark(r.pk),
            fk: mark(r.fk),
            nn: mark(r.nn),
            uq: mark(r.uq),
            ai: mark(r.ai),
            defaultVal: r.defaultVal,
            columnDc: r.columnDc,
        })),
    });
    downloadBlob(blob, `컬럼정의서_${safeName(projectNm)}_${safeName(branchNm)}_${fileStamp()}.xlsx`);
}
