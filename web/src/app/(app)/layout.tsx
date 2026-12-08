import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth";

export default function SignedInLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthProvider>
      <AppShell>{children}</AppShell>
    </AuthProvider>
  );
}
