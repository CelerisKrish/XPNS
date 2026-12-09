import { useUser } from "./auth";
import { Notice } from "./ui/notice";
export function AdminOnly({ children }) {
    const user = useUser();
    if (user.role !== "admin")
        return <Notice tone="error">Only the founder can open this page.</Notice>;
    return <>{children}</>;
}
