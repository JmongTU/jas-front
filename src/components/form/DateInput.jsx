import { useForm } from "@/components/form/FormContext";
import { useRequired } from "@/components/form/validation.js";
import DatePicker from "react-datepicker";

function toDate(str) {
    if (!str) return null;
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
}

function toStr(date) {
    if (!date) return "";
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export default function DateInput({
    className
    , disabled
    , readonly
    , required
    , validator
    , panel
    , id
    , value
    , setData
    , onChange
    , style
}) {
    const form = useForm();
    const fieldKey = id;
    const rawValue = (form?.data && fieldKey) ? form.data[fieldKey] : value ?? "";
    const selectedDate = toDate(rawValue);
    const { invalid, clearInvalid } = useRequired({ panel, required, id, value: rawValue });

    const handleChange = (date) => {
        clearInvalid();
        const str = toStr(date);

        if (setData) {
            setData(str);

        } else {

            if (form?.setData && fieldKey) {
                form.setData((prev) => ({
                    ...prev,
                    [fieldKey]: str,
                }));
            }

        }

        if (onChange) onChange(str);
    };

    return (
        <DatePicker
            className={[className, invalid && "form-invalid"].filter(Boolean).join(" ") || undefined}
            id={id}
            disabled={disabled}
            readOnly={readonly}
            selected={selectedDate}
            onChange={handleChange}
            dateFormat="yyyy-MM-dd"
            popperPlacement="bottom-start"
            style={style}
            // 달력으로만 고른다 : 브라우저 자동완성(이전 입력값 목록) 끄고, 키 입력 · 붙여넣기 · 한글 조합 입력을 막는다
            autoComplete="off"
            onKeyDown={(e) => {
                e.preventDefault();
                if (e.key === 'Backspace' || e.key === 'Delete') handleChange(null);    // 지우기만 키보드로 허용
            }}
            onChangeRaw={(e) => { if (e?.target instanceof HTMLInputElement) e.preventDefault(); }}    // 달력 클릭은 그대로 두고 입력칸 글자 변경만 무시
        />
    );
}