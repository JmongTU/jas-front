import { useForm } from "@/components/form/FormContext";
import { useRequired } from "@/components/form/validation.js";

/**
 * panel + required : 같은 panel 의 필수 인풋을 validatePanel(panel) 로 한 번에 검사 (validation.js)
 */
export default function Input({
    className
    , type
    , placeholder
    , required
    , disabled
    , readonly
    , maxlength
    , list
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

    const currentValue = (form?.data && fieldKey ? form.data[fieldKey] : value) ?? "";
    const { invalid, clearInvalid } = useRequired({ panel, required, id, value: currentValue });

    const handleChange = (e) => {
        clearInvalid();
        const val = e.target.value;
        if (setData) {
            setData(value);

        } else {
            if (form?.setData && fieldKey) {
                form.setData((prev) => ({
                    ...prev,
                    [fieldKey]: val,
                }));
            }

        }

        if(onChange) {
            onChange(e)
        }

    };

    return (
        <input
            type={type || "text"}
            className={"form-input " + (className || "") + (invalid ? " form-invalid" : "")}
            placeholder={placeholder}
            disabled={disabled}
            readOnly={readonly}
            maxLength={maxlength}
            list={list}
            id={id}
            value={currentValue}
            style={style}
            onChange={handleChange}
        />
    );
}