import { useForm } from "@/components/form/FormContext";

/**
 * options : [{ value, label, disabled }]
 * placeholder 를 주면 value '' 인 첫 항목으로 노출
 */
export default function Select({
    className
    , id
    , value
    , options = []
    , placeholder
    , disabled
    , onChange
    , style
}) {

    const form = useForm();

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
            {options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                </option>
            ))}
        </select>
    );
}
