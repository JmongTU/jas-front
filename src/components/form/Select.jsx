import { useForm } from "@/components/form/FormContext";
import storeCode from "@/js/store/store-code.js";

/**
 * options : [{ value, label, disabled }]
 * code    : 메인코드 ID. 로그인 때 받아 둔 하위코드로 options 를 자동 구성 (options 를 직접 주면 options 우선)
 * placeholder 를 주면 value '' 인 첫 항목으로 노출
 */
export default function Select({
    className
    , id
    , value
    , options
    , code
    , placeholder
    , disabled
    , onChange
    , style
}) {

    const form = useForm();
    const codeOptions = storeCode.useOptions(code);
    const optionList = options ?? codeOptions;

    const currentValue = (form?.data && id ? form.data[id] : value) ?? "";

    const handleChange = (e) => {
        const val = e.target.value;
        if (form?.setData && id) {
            form.setData((prev) => ({
                ...prev,
                [id]: val,
            }));
        }

        if(onChange) {
            onChange(e)
        }
    };

    return (
        <select
            className={"form-input form-select " + (className || "")}
            id={id}
            value={currentValue}
            disabled={disabled}
            style={style}
            onChange={handleChange}
        >
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {optionList.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                </option>
            ))}
        </select>
    );
}
