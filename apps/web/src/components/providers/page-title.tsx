import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { brand } from "@/lib/brand";

interface PageTitleContextValue {
    title: string;
    setTitle: (title: string) => void;
}

const PageTitleContext = createContext<PageTitleContextValue>({
    title: brand.name,
    setTitle: () => {},
});

export function PageTitleProvider({ children }: { children: ReactNode }) {
    const [title, setTitle] = useState(brand.name);
    return (
        <PageTitleContext.Provider value={{ title, setTitle }}>
            {children}
        </PageTitleContext.Provider>
    );
}

/** Call in any page component to set the breadcrumb title in the topbar. */
export function usePageTitle(title: string) {
    const { setTitle } = useContext(PageTitleContext);
    useEffect(() => {
        setTitle(title);
    }, [title, setTitle]);
}

export function useCurrentPageTitle() {
    return useContext(PageTitleContext).title;
}
