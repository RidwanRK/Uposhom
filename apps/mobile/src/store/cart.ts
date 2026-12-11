import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** A medicine in the order being put together. The price is only an estimate until the quote. */
export interface CartItem {
  drugId: string;
  nameEn: string;
  nameBn: string;
  strength: string;
  form: string;
  indicativePrice: number;
  qty: number;
}

/** What the customer typed last time, so the next order is quicker. Kept on this phone only. */
export interface OrderContact {
  name: string;
  phone: string;
  address: string;
}

export const MAX_ITEMS = 20;
export const MAX_QTY = 500;

interface CartState {
  items: CartItem[];
  contact: OrderContact;
  /** Returns false when the cart is already at MAX_ITEMS and this medicine is not in it. */
  add: (item: Omit<CartItem, 'qty'>, qty?: number) => boolean;
  setQty: (drugId: string, qty: number) => void;
  remove: (drugId: string) => void;
  /** Starts over with these medicines (e.g. sending a declined order to another store). */
  replace: (items: CartItem[]) => void;
  clear: () => void;
  setContact: (c: OrderContact) => void;
  /** On sign-out: the medicines and the saved name, number and address go. */
  reset: () => void;
}

const clampQty = (n: number) => Math.min(MAX_QTY, Math.max(1, Math.round(n)));

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      contact: { name: '', phone: '', address: '' },
      add: (item, qty = 10) => {
        let added = true;
        set((s) => {
          const found = s.items.find((i) => i.drugId === item.drugId);
          if (found) {
            return {
              items: s.items.map((i) =>
                i.drugId === item.drugId ? { ...i, qty: clampQty(i.qty + qty) } : i,
              ),
            };
          }
          if (s.items.length >= MAX_ITEMS) {
            added = false;
            return s;
          }
          return { items: [...s.items, { ...item, qty: clampQty(qty) }] };
        });
        return added;
      },
      setQty: (drugId, qty) =>
        set((s) => ({
          items: s.items.map((i) => (i.drugId === drugId ? { ...i, qty: clampQty(qty) } : i)),
        })),
      remove: (drugId) => set((s) => ({ items: s.items.filter((i) => i.drugId !== drugId) })),
      replace: (items) => set({ items: items.slice(0, MAX_ITEMS) }),
      clear: () => set({ items: [] }),
      setContact: (contact) => set({ contact }),
      reset: () => set({ items: [], contact: { name: '', phone: '', address: '' } }),
    }),
    { name: 'uposhom.cart', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** A starting quantity: a strip of 10 for tablets and capsules, one of anything else. */
export function defaultQty(form: string): number {
  return /^(tablet|capsule)/i.test(form) ? 10 : 1;
}
