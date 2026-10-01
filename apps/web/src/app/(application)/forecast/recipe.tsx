import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/(application)/forecast/recipe")({
    component: Outlet,
});
