// Tiny shell context: may the move bar (and undo/redo, keyboard turns) be shown right now?
// Always in My cube (except while its step player is open, whose controls then drive the cube);
// elsewhere only while a panel asks for it (Learn's "Try it yourself").
// It also carries the armed "other way" / "twice" modifier (shared by the buttons and the
// keyboard), and whether a step player is open, so the phone layout can give it more room.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useCube } from '../state/cube';

/** Tapped (or typed) before a face: the next turn goes the other way (') or twice (2). */
export type MoveModifier = '' | "'" | '2';

export interface MoveBarApi {
  /** Is the move bar on screen? */
  visible: boolean;
  /** Ask for the move bar (true) or give it back (false). */
  request(on: boolean): void;
  /** Is a step player (with a pattern loaded) on screen? */
  playerOpen: boolean;
  /** The player says it is shown (true) or gone (false). */
  setPlayerOpen(on: boolean): void;
  /** The armed modifier for the next turn ('' = none). */
  modifier: MoveModifier;
  setModifier(m: MoveModifier): void;
}

const MoveBarContext = createContext<MoveBarApi>({
  visible: false,
  request: () => undefined,
  playerOpen: false,
  setPlayerOpen: () => undefined,
  modifier: '',
  setModifier: () => undefined,
});

export function MoveBarProvider({ children }: { children: ReactNode }) {
  const { mode } = useCube();
  // A request belongs to the mode it was made in: a new mode starts without a borrowed move bar.
  const [requested, setRequested] = useState<{ mode: string; on: boolean }>({ mode, on: false });
  const [player, setPlayer] = useState<{ mode: string; on: boolean }>({ mode, on: false });
  const playerOpen = player.mode === mode && player.on;
  const visible = (mode === 'mycube' && !playerOpen) || (requested.mode === mode && requested.on);
  const [armed, setModifier] = useState<MoveModifier>('');
  // A hidden move bar never keeps a modifier armed for later.
  const modifier = visible ? armed : '';
  // Stable per mode, so panels' effects that depend on them don't re-run on every change.
  const request = useCallback((on: boolean) => setRequested({ mode, on }), [mode]);
  const setPlayerOpen = useCallback((on: boolean) => setPlayer({ mode, on }), [mode]);
  const api = useMemo<MoveBarApi>(
    () => ({ visible, request, playerOpen, setPlayerOpen, modifier, setModifier }),
    [visible, request, playerOpen, setPlayerOpen, modifier],
  );
  return <MoveBarContext.Provider value={api}>{children}</MoveBarContext.Provider>;
}

export function useMoveBar(): MoveBarApi {
  return useContext(MoveBarContext);
}
