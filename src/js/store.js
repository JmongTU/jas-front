import { create } from 'zustand';

export const store = create((set, get) => ({
    data: {},

    set: (key, value) =>
        set((state) => ({
            data: {
                ...state.data,
                [key]: value
            }
        })),

    remove: (key) =>
        set((state) => {
            const newData = { ...state.data };
            delete newData[key];
            return { data: newData };
        }),

    removeAll: () => {
        set((state) => ({
            data: {}
        }))
    },

    get: (key) => get().data[key],
}));