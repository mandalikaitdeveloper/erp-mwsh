export type RequestUser = {
    id: string;
    role: string;
    perms: string[];
    email: string;
    is_system: boolean;
};

export type ApiResponse<T> =
    | { success: true; data: T }
    | { success: false; message: string; code: string };

export type PaginatedResponse<T, Q extends object = object> = {
    items:  T[];
    total:  number;
    page:   number;
    take:   number;
    query:  Q;
};
