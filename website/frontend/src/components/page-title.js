import { createContext, useContext } from "react";

/**
 * The name the phone's top bar shows for the current screen. A page heading that says the same
 * thing is hidden on phones (kept for screen readers), so no screen names itself twice.
 */
export const TopBarTitle = createContext(null);
export const useTopBarTitle = () => useContext(TopBarTitle);
