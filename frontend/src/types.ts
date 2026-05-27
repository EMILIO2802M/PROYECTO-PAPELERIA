export type Category = {
  id: string;
  slug: string;
  name: string;
  accentColor: string;
  _count?: {
    products: number;
  };
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  brand: string;
  itemType?: string | null;
  sizeLabel?: string | null;
  colorLabel?: string | null;
  unitsPerPack?: number | null;
  packsPerBox?: number | null;
  stockBoxes: number;
  stockPacks: number;
  price: number;
  category?: {
    id: string;
    slug: string;
    name: string;
    accentColor: string;
  };
};

export type AuthRole = "customer" | "admin";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
};

export type AuthResponse = {
  user: SessionUser;
  token: string;
};

export type ProductInput = {
  sku: string;
  name: string;
  categorySlug: string;
  brand: string;
  itemType?: string;
  sizeLabel?: string;
  colorLabel?: string;
  unitsPerPack?: number;
  packsPerBox?: number;
  price: number;
  stockBoxes: number;
  stockPacks: number;
};
