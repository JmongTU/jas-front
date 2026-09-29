import { createContext, useContext } from "react";

export const FormContext = createContext(null);

export function FormProvider({ data, setData, children }) {
    return (
        <FormContext.Provider value={{ data, setData }}>
            {children}
        </FormContext.Provider>
    );
}

export function useForm() {
    return useContext(FormContext);
}