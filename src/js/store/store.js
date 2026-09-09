import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export const store = create(
    persist(
        (set, get) => ({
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
                set(() => ({
                    data: {}
                }))
            },

            get: (key) => get().data[key],
        }),
        {
            name: 'jas-storage',
            storage: createJSONStorage(() => sessionStorage),
        }
    )
);