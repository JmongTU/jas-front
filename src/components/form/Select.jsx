import { useForm } from "@/components/form/FormContext";
import { useRequired } from "@/components/form/validation.js";
import storeCode from "@/js/store/store-code.js";

/**
 * options : [{ value, label, disabled }]
 * code    : 메인코드 ID. 로그인 때 받아 둔 하위코드로 options 를 자동 구성 (options 를 직접 주면 options 우선)
 * placeholder 를 주면 value '' 인 첫 항목으로 노출
 * panel + required : 같은 panel 의 필수 인풋을 validatePanel(panel) 로 한 번에 검사 (validation.js)
 */
export default function Select({
    className
    , id
    , value
    , options
    , code
    , placeholder
    , required
    , panel
    , disabled
    , onChange
    , style
}) {

    const form = useForm();
    const codeOptions = storeCode.useOptions(code);
    const optionList = options ?? codeOptions;

    const currentValue = (form?.data && id ? form.data[id] : value) ?? "";
    const { invalid, clearInvalid } = useRequired({ panel, required, id, value: currentValue });

    const handleChange = (e) => {
        clearInvalid();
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
            className={"form-input form-select " + (className || "") + (invalid ? " form-invalid" : "")}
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
