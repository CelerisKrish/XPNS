import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/components/auth";
import { Logo, LogoLoader } from "@/components/brand/logo";
import { DeviceAccess } from "@/components/device-access";
import { Button } from "@/components/ui/button";
import { afterSignIn, loginUrl } from "@/lib/next";

/**
 * Shown right after signing in on a phone or browser that has not been set up yet: the camera
 * prompt and the photo picker, then on to XPNS. People new to XPNS get the same in the welcome.
 */
export default function DevicePage() {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    useEffect(() => {
        if (!loading && !user)
            void navigate(loginUrl(window.location), { replace: true });
    }, [loading, user, navigate]);
    if (!user)
        return <LogoLoader />;
    return (<main className="min-h-screen bg-background px-5 py-8 sm:px-10">
      <div className="mx-auto max-w-3xl">
        <Logo />
        <h1 className="mt-10 text-[28px] font-semibold leading-tight tracking-[-0.02em]">Welcome back, {user.full_name.split(" ")[0] ?? ""}.</h1>
        <p className="mt-2 max-w-xl text-[15px] text-muted">
          This phone or browser is new to XPNS. Allow the camera and check your photos, so adding a bill is one tap.
        </p>
        <div className="mt-8">
          <DeviceAccess />
        </div>
        <div className="mt-8 flex justify-end">
          <Button type="button" size="lg" onClick={() => { void navigate(afterSignIn(user, params.get("next")), { replace: true }); }}>
            Continue
          </Button>
        </div>
      </div>
    </main>);
}
