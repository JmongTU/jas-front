import { useForm } from "@/components/form/FormContext";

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

    const handleChange = (e) => {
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
            className={"form-input " + (className || "")}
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