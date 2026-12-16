import { Navigate } from "react-router";
import { useUser } from "./auth";
/** Founder pages: anyone else opening one (an old link, a typed address) lands on their Home. */
export function AdminOnly({ children }) {
    const user = useUser();
    if (user.role !== "admin")
        return <Navigate to="/" replace/>;
    return <>{children}</>;
}
