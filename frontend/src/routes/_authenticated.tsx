import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useAppStore } from "@/store/useAppStore";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: () => {
    if (typeof window === "undefined") return;
    const { token } = useAppStore.getState();
    if (!token) {
      throw redirect({ to: "/login" });
    }
  },
  component: () => <Outlet />,
});
