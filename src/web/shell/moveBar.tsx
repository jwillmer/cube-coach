// Tiny shell context: may the move bar (and undo/redo, keyboard turns) be shown right now?
// Always in My cube; elsewhere only while a panel asks for it (Learn's "Try it yourself").
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useCube } from '../state/cube';

export interface MoveBarApi {
  /** Is the move bar on screen? */
  visible: boolean;
  /** Ask for the move bar (true) or give it back (false). Ignored in My cube, where it always shows. */
  request(on: boolean): void;
}

const MoveBarContext = createContext<MoveBarApi>({ visible: false, request: () => undefined });

export function MoveBarProvider({ children }: { children: ReactNode }) {
  const { mode } = useCube();
  // A request belongs to the mode it was made in: a new mode starts without a borrowed move bar.
  const [requested, setRequested] = useState<{ mode: string; on: boolean }>({ mode, on: false });
  const visible = mode === 'mycube' || (requested.mode === mode && requested.on);
  const api = useMemo<MoveBarApi>(
    () => ({ visible, request: (on: boolean) => setRequested({ mode, on }) }),
    [visible, mode],
  );
  return <MoveBarContext.Provider value={api}>{children}</MoveBarContext.Provider>;
}

export function useMoveBar(): MoveBarApi {
  return useContext(MoveBarContext);
}
