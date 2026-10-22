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
            onKeyDown={(e) => e.preventDefault()}
        />
    );
}