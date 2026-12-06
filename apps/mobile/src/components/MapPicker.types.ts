export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapPickerProps {
  visible: boolean;
  /** Where the map opens. Null: the phone's location if it was allowed before, else central Dhaka. */
  initial: LatLng | null;
  title?: string;
  onConfirm: (point: LatLng) => void;
  onClose: () => void;
}

/** Central Dhaka: where the map opens when there is nothing better to start from. */
export const DHAKA: LatLng = { lat: 23.8103, lng: 90.4125 };
