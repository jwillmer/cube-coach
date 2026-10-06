// Focus view ("solve view"): only the cube, its view controls and the move bar — no panel, and
// a thin top bar instead of the header. For solving with a real cube in hand. Toggled by the
// stage toolbar button or Alt+F; Esc and the phone's Back button leave it.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export interface FocusViewApi {
  focus: boolean;
  setFocus(on: boolean): void;
}

const FocusViewContext = createContext<FocusViewApi>({ focus: false, setFocus: () => undefined });

export function FocusViewProvider({ children }: { children: ReactNode }) {
  const [focus, setFocus] = useState(false);
  const api = useMemo(() => ({ focus, setFocus }), [focus]);
  return <FocusViewContext.Provider value={api}>{children}</FocusViewContext.Provider>;
}

export function useFocusView(): FocusViewApi {
  return useContext(FocusViewContext);
}
