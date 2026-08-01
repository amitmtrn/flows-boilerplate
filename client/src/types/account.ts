/** Mirrors the server's `AccountResponse` (server/src/types/account.ts). */
export interface Account {
  _id: string;
  email: string | null;
  name: string | null;
  photoURL: string | null;
  role: 'user' | 'admin';
  settings: {
    locale: string;
    theme: 'system' | 'light' | 'dark';
  };
  createdAt: string;
}

export interface UpdateAccountInput {
  name?: string;
  settings?: Partial<Account['settings']>;
}
