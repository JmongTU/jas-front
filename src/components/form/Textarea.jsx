import { useForm } from "@/components/form/FormContext";

export default function Textarea({
    className
    , placeholder
    , required
    , disabled
    , readonly
    , maxlength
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
        if (!!setData) {
            setData(e);
            return;
        }

        const val = e.target.value;
        if (form?.setData && fieldKey) {
            form.setData((prev) => ({
                ...prev,
                [fieldKey]: val,
            }));
        }

        if(!!onChange) {
            onChange(e)
        }
    };

    return (
        <textarea
            className={"form-textarea " + (className || "")}
            placeholder={placeholder}
            disabled={disabled}
            readOnly={readonly}
            maxLength={maxlength}
            id={id}
            value={currentValue}
            style={style}
            onChange={handleChange}
        />
    );
}