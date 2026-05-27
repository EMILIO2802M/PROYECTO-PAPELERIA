import axios from "axios";

import type { AuthResponse, Category, Product, ProductInput, SessionUser } from "./types";

export const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4005/api";

const api = axios.create({
  baseURL: API_BASE_URL
});

const TOKEN_KEY = "papeleria_token";

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem(TOKEN_KEY);

    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {

  }

  return config;
});

export function setAuthToken(token: string | null) {
  if (typeof localStorage === "undefined") {
    return;
  }

  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getStoredAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function fetchCategories(): Promise<Category[]> {
  const { data } = await api.get<Category[]>("/categories");
  return data;
}

export async function fetchProducts(params: {
  category?: string;
  search?: string;
  brand?: string;
}): Promise<Product[]> {
  const { data } = await api.get<Product[]>("/products", {
    params
  });

  return data;
}

export async function registerUser(payload: {
  name: string;
  email: string;
  password: string;
  role: "customer" | "admin";
}): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/register", payload);
  return data;
}

export async function loginUser(payload: { email: string; password: string }): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/login", payload);
  return data;
}

export async function fetchCurrentUser(): Promise<SessionUser> {
  const { data } = await api.get<{ user: SessionUser }>("/auth/me");
  return data.user;
}

export async function createProduct(payload: ProductInput): Promise<Product> {
  const { data } = await api.post<Product>("/products", payload);
  return data;
}

export async function updateProduct(productId: string, payload: ProductInput): Promise<Product> {
  const { data } = await api.put<Product>(`/products/${productId}`, payload);
  return data;
}

export async function deleteProduct(productId: string): Promise<void> {
  await api.delete(`/products/${productId}`);
}
