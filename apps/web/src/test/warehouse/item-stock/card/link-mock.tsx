import type { AnchorHTMLAttributes, ReactNode } from "react";

type MockLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    to: string;
    params?: Record<string, string>;
    search?: Record<string, unknown>;
    children?: ReactNode;
};

/**
 * A stand-in for the router `Link` in tests that render without a router. It builds the href from `to`, `params`, and
 * `search` as the router does for a plain string search: a `$name` segment takes its encoded param (the repo tests
 * mock `Link` the same way, for example `warehouse/components/detail.test.tsx`).
 */
export function MockLink({ to, params, search, children, ...rest }: MockLinkProps) {
    const path = to.replace(/\$(\w+)/g, (_match, name: string) => encodeURIComponent(params?.[name] ?? ""));
    const pairs = Object.entries(search ?? {})
        .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
        .map(([key, value]): [string, string] => [key, String(value)]);
    const query = new URLSearchParams(pairs).toString();
    return <a href={query ? `${path}?${query}` : path} {...rest}>{children}</a>;
}
