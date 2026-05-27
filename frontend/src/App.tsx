import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { downloadReceiptPDF, sendReceiptViaEmail } from './utils/receipt';

import {
  API_BASE_URL,
  createProduct,
  deleteProduct,
  fetchCategories,
  fetchCurrentUser,
  fetchProducts,
  getStoredAuthToken,
  loginUser,
  registerUser,
  setAuthToken,
  updateProduct
} from "./api";
import type { AuthRole, Category, Product, ProductInput, SessionUser } from "./types";

const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;
const productImageUrl = (sku: string) => assetUrl(`/assets/${sku}.jpg`);

type AuthMode = "login" | "register";

type ProductFormState = {
  sku: string;
  name: string;
  categorySlug: string;
  brand: string;
  itemType: string;
  sizeLabel: string;
  colorLabel: string;
  unitsPerPack: string;
  packsPerBox: string;
  price: string;
  stockBoxes: string;
  stockPacks: string;
};

type AuthFormState = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

function getEmptyProductForm(categorySlug = ""): ProductFormState {
  return {
    sku: "",
    name: "",
    categorySlug,
    brand: "",
    itemType: "",
    sizeLabel: "",
    colorLabel: "",
    unitsPerPack: "",
    packsPerBox: "",
    price: "",
    stockBoxes: "0",
    stockPacks: "0"
  };
}

function productToForm(product: Product): ProductFormState {
  return {
    sku: product.sku,
    name: product.name,
    categorySlug: product.category?.slug ?? "",
    brand: product.brand,
    itemType: product.itemType ?? "",
    sizeLabel: product.sizeLabel ?? "",
    colorLabel: product.colorLabel ?? "",
    unitsPerPack: product.unitsPerPack ? String(product.unitsPerPack) : "",
    packsPerBox: product.packsPerBox ? String(product.packsPerBox) : "",
    price: String(product.price),
    stockBoxes: String(product.stockBoxes),
    stockPacks: String(product.stockPacks)
  };
}

function formToProductInput(form: ProductFormState): ProductInput {
  return {
    sku: form.sku.trim(),
    name: form.name.trim(),
    categorySlug: form.categorySlug,
    brand: form.brand.trim(),
    itemType: form.itemType.trim() || undefined,
    sizeLabel: form.sizeLabel.trim() || undefined,
    colorLabel: form.colorLabel.trim() || undefined,
    unitsPerPack: form.unitsPerPack ? Number(form.unitsPerPack) : undefined,
    packsPerBox: form.packsPerBox ? Number(form.packsPerBox) : undefined,
    price: Number(form.price),
    stockBoxes: Number(form.stockBoxes),
    stockPacks: Number(form.stockPacks)
  };
}

export default function App() {
  function getAvailablePacks(product: Product) {
    const boxes = Number(product.stockBoxes ?? 0);
    const packs = Number(product.stockPacks ?? 0);
    const packsPerBox = Number(product.packsPerBox ?? 1) || 1;
    const available = boxes * packsPerBox + packs;
    return Number.isFinite(available) ? available : 0;
  }
  function getAvailableBoxes(product: Product) {
    const packsPerBox = Number(product.packsPerBox ?? 1) || 1;
    const availablePacks = getAvailablePacks(product);
    return Math.floor(availablePacks / packsPerBox);
  }
  function hasLowBoxStock(product: Product) {
    return getAvailableBoxes(product) === 1;
  }
  const [toast, setToast] = useState<{ message: string; visible: boolean }>({ message: "", visible: false });

  function showToast(message: string, ms = 3500) {
    setToast({ message, visible: true });
    setTimeout(() => setToast({ message: "", visible: false }), ms);
  }
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>("");
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authRole, setAuthRole] = useState<AuthRole>("customer");
  const [authSaving, setAuthSaving] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authForm, setAuthForm] = useState<AuthFormState>({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<ProductFormState>(getEmptyProductForm());
  const [productSaving, setProductSaving] = useState(false);
  const [productError, setProductError] = useState<string | null>(null);

  useEffect(() => {
    const loadSession = async () => {
      const token = getStoredAuthToken();

      if (!token) {
        setSessionLoading(false);
        return;
      }

      try {
        const user = await fetchCurrentUser();
        setSessionUser(user);
        setAuthOpen(false);
      } catch {
        setAuthToken(null);
      } finally {
        setSessionLoading(false);
      }
    };

    loadSession();
  }, []);

  const refreshCategories = async () => {
    try {
      const data = await fetchCategories();
      setCategories(data);
    } catch {
      setError("No se pudieron cargar las categorias.");
    }
  };

  const refreshProducts = async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await fetchProducts({
        category: activeCategory || undefined,
        search: search || undefined,
        brand: brand || undefined
      });

      setProducts(data);
    } catch {
      setError("No se pudieron cargar los productos. Verifica que la API este activa.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshCategories();
  }, []);

  useEffect(() => {
    refreshProducts();
  }, [activeCategory, search, brand]);

  const brands = useMemo(() => {
    const uniq = new Set(products.map((product) => product.brand));
    return [...uniq].sort((a, b) => a.localeCompare(b));
  }, [products]);

  useEffect(() => {
    if (!productForm.categorySlug && categories.length > 0) {
      setProductForm((current) => ({
        ...current,
        categorySlug: categories[0].slug
      }));
    }
  }, [categories, productForm.categorySlug]);

  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<Array<{ sku: string; name: string; price: number; qty: number; productId: string; unit?: 'box' | 'pack' }>>(() => {
    try {
      const raw = localStorage.getItem("papeleria_cart");
      const parsed = raw ? JSON.parse(raw) : [];
      return parsed.map((it: any) => ({ ...(it || {}), unit: it.unit || 'box' }));
    } catch {
      return [];
    }
  });

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [successOrder, setSuccessOrder] = useState<any>(null);
  const [successOpen, setSuccessOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("papeleria_cart", JSON.stringify(cartItems));
    } catch {

    }
  }, [cartItems]);

  const cartCount = useMemo(() => cartItems.reduce((total, item) => total + item.qty, 0), [cartItems]);
  const cartTotal = useMemo(() => {
    return cartItems.reduce((total, item) => {
      const product = products.find((p) => p.id === item.productId);
      const packsPerBox = product?.packsPerBox || 1;

      const unitPrice = item.unit === 'box' ? item.price : item.price / packsPerBox;
      return total + unitPrice * item.qty;
    }, 0);
  }, [cartItems, products]);

  const canManageProducts = sessionUser?.role === "admin";

  function resetProductForm(nextCategorySlug = categories[0]?.slug ?? "") {
    setEditingProductId(null);
    setProductForm(getEmptyProductForm(nextCategorySlug));
    setProductError(null);
  }

  function startEditProduct(product: Product) {
    setEditingProductId(product.id);
    setProductForm(productToForm(product));
    setProductError(null);
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canManageProducts) {
      setProductError("Solo un administrador puede modificar productos.");
      return;
    }

    if (!productForm.categorySlug) {
      setProductError("Selecciona una categoría.");
      return;
    }

    const payload = formToProductInput(productForm);

    if (!payload.sku || !payload.name || !payload.brand || !payload.price || Number.isNaN(payload.price)) {
      setProductError("Completa SKU, nombre, marca y precio.");
      return;
    }

    if (payload.stockBoxes > 2) {
      setProductError("El stock en cajas no puede ser mayor a 2.");
      return;
    }


    setProductSaving(true);
    setProductError(null);

    try {
      if (editingProductId) {
        await updateProduct(editingProductId, payload);
      } else {
        await createProduct(payload);
      }

      await Promise.all([refreshProducts(), refreshCategories()]);
      resetProductForm(payload.categorySlug);
    } catch (error) {
      setProductError(error instanceof Error ? error.message : "No se pudo guardar el producto.");
    } finally {
      setProductSaving(false);
    }
  }

  async function handleRandomizeStock(min = 0, max = 2) {
    const token = getStoredAuthToken();
    if (!token) {
      showToast('Necesitas iniciar sesión como admin para randomizar stock.');
      return;
    }

    try {
      const resp = await fetch(`${API_BASE_URL}/products/randomize-stock?min=${min}&max=${max}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ message: 'error' }));
        showToast(`Error: ${err.message || 'no autorizado'}`);
        return;
      }

      const body = await resp.json();
      showToast(`Stock randomizado: ${body.count} productos actualizados.`);
      console.info('Randomize stock result:', body);
      await refreshProducts();
    } catch (error) {
      console.error('Randomize stock failed', error);
      showToast('Error al randomizar stock. Revisa la consola.');
    }
  }

  async function removeProduct(product: Product) {
    if (!canManageProducts) {
      return;
    }

    const confirmed = window.confirm(`¿Eliminar ${product.name}?`);

    if (!confirmed) {
      return;
    }

    setProductSaving(true);

    try {
      await deleteProduct(product.id);
      if (editingProductId === product.id) {
        resetProductForm(categories[0]?.slug ?? "");
      }
      await Promise.all([refreshProducts(), refreshCategories()]);
    } catch (error) {
      setProductError(error instanceof Error ? error.message : "No se pudo eliminar el producto.");
    } finally {
      setProductSaving(false);
    }
  }

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (authMode === "register" && authForm.password !== authForm.confirmPassword) {
      setAuthError("Las contraseñas no coinciden.");
      return;
    }

    setAuthSaving(true);
    setAuthError(null);

    try {
      const session =
        authMode === "register"
          ? await registerUser({
              name: authForm.name,
              email: authForm.email,
              password: authForm.password,
              role: authRole
            })
          : await loginUser({
              email: authForm.email,
              password: authForm.password
            });

      setAuthToken(session.token);
      setSessionUser(session.user);
      setAuthOpen(false);
      setAuthMode("login");
      setAuthForm({ name: "", email: "", password: "", confirmPassword: "" });
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "No se pudo completar la autenticación.");
    } finally {
      setAuthSaving(false);
    }
  }

  function logout() {
    setAuthToken(null);
    setSessionUser(null);
    setAuthOpen(true);
  }

  function addToCart(product: Product, unit: 'box' | 'pack' = 'box') {
    const availablePacks = getAvailablePacks(product);
    const requiredPacks = unit === 'box' ? (product.packsPerBox || 1) * 1 : 1;

    // If user requests more than available, we'll allow adding but adjust to the maximum available
    if (availablePacks < requiredPacks) {
      const maxQty = unit === 'box' ? Math.floor(availablePacks / (product.packsPerBox || 1)) : availablePacks;
      if (maxQty <= 0) {
        showToast(`Lo sentimos, ${product.name} no tiene stock disponible.`);
        return;
      }
      // add as many as available (maxQty)
      setCartItems((prev) => {
        const idx = prev.findIndex((p) => p.sku === product.sku && (p.unit || 'box') === unit);
        if (idx >= 0) {
          const copy = prev.slice();
          copy[idx] = { ...copy[idx], qty: copy[idx].qty + maxQty };
          return copy;
        }
        return [...prev, { sku: product.sku, name: product.name, price: product.price, qty: maxQty, productId: product.id, unit }];
      });
      showToast(`Cantidad ajustada: solo hay stock disponible.`);
      setCartOpen(true);
      return;
    }

    // stockMinimum warning removed per user request

    setCartItems((prev) => {
      const idx = prev.findIndex((p) => p.sku === product.sku && (p.unit || 'box') === unit);
      if (idx >= 0) {
        const currentQty = prev[idx].qty;
        const newQty = currentQty + 1;
        const neededPacks = unit === 'box' ? newQty * (product.packsPerBox || 1) : newQty;
        if (neededPacks > availablePacks) {
          showToast(`No hay suficiente stock para este producto. Se ajustará la cantidad.`);
          return prev;
        }

        const copy = prev.slice();
        copy[idx] = { ...copy[idx], qty: newQty };
        return copy;
      }

      return [...prev, { sku: product.sku, name: product.name, price: product.price, qty: 1, productId: product.id, unit }];
    });
    setCartOpen(true);
  }

  function changeQty(sku: string, qty: number, unit: 'box' | 'pack' = 'box') {
    setCartItems((prev) => {
      const updated = prev.map((p) => (p.sku === sku && (p.unit || 'box') === unit ? { ...p, qty: Math.max(0, qty) } : p)).filter((p) => p.qty > 0);

      return updated.map((it) => {
        const product = products.find((p) => p.id === it.productId);
        if (!product) return it;
        const availablePacks = getAvailablePacks(product);
        const requestedPacks = (it.unit === 'box' ? it.qty * (product.packsPerBox || 1) : it.qty);
        if (requestedPacks > availablePacks) {
          showToast(`Cantidad solicitada para ${it.name} excede el stock disponible. Se ajustará.`);
          const maxQty = it.unit === 'box' ? Math.floor(availablePacks / (product.packsPerBox || 1)) : availablePacks;
          return { ...it, qty: Math.max(0, maxQty) };
        }
        return it;
      });
    });
  }

  function clearCart() {
    setCartItems([]);
  }

  async function processCheckout(customerName: string, customerEmail: string, customerPhone: string) {
    if (cartItems.length === 0) {
      showToast('El carrito está vacío');
      return;
    }

    setCheckoutLoading(true);
    try {
      // Normalize phone: if user omitted country code, assume +57
      const normalizePhone = (phone?: string, defaultCountry = '57') => {
        if (!phone) return undefined;
        const raw = String(phone).trim();
        if (!raw) return undefined;
        // Keep leading + if present, otherwise build +<country><digits>
        const digits = raw.replace(/\D/g, '');
        if (raw.startsWith('+')) {
          return `+${digits}`;
        }
        // If digits length looks local (<=10), assume default country
        if (digits.length <= 10) {
          return `+${defaultCountry}${digits}`;
        }
        // Otherwise assume it already includes country code
        return `+${digits}`;
      };

      const normalizedCustomerPhone = normalizePhone(customerPhone);

      const itemsWithPacks = cartItems.map(item => {
        const product = products.find(p => p.id === item.productId);
        const unit = (item as any).unit || 'box';
        const quantityInPacks = unit === 'box' && product ? item.qty * (product.packsPerBox || 1) : item.qty;
        const packsPerBox = product?.packsPerBox || 1;
        // Send unitPrice measured in 'packs' (backend uses packs as base unit)
        const unitPricePerPack = unit === 'box' && product ? item.price / packsPerBox : item.price;
        return {
          productId: item.productId,
          quantity: quantityInPacks,
          unitPrice: unitPricePerPack,
        };
      });

      const response = await fetch(`${API_BASE_URL}/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone: normalizedCustomerPhone || undefined,
          items: itemsWithPacks,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        showToast(`Error: ${error.error}`);
        return;
      }

      const result = await response.json();
      setCheckoutOpen(false);
      setCartItems([]);
      localStorage.removeItem('papeleria_cart');
      // Merge updated stock values from server into local products (best-effort), then refresh full list
      try {
        if (result?.order?.items && Array.isArray(result.order.items)) {
          setProducts((prev) => {
            const updated = prev.map((p) => {
              const match = result.order.items.find((it: any) => it.sku === p.sku);
              if (!match) return p;
              return { ...p, stockBoxes: match.stockBoxes ?? p.stockBoxes, stockPacks: match.stockPacks ?? p.stockPacks, packsPerBox: match.packsPerBox ?? p.packsPerBox };
            });
            return updated;
          });
        }

        // Refresh with current filters to get updated stock
        await refreshProducts();
        
        // Force a re-render to ensure badge updates
        setProducts(prev => [...prev]);
      } catch (err) {
        // ignore
      }

      setSuccessOrder({
        ...result.order,
        customerPhone,
      });
      setSuccessOpen(true);
    } catch (err) {
      showToast(`Error procesando la orden.`);
    } finally {
      setCheckoutLoading(false);
    }
  }

  const showcaseCards = useMemo(
    () =>
      products.length > 0
        ? products
        : [
            {
              id: "demo-1",
              sku: "ES-LAP-BIC-16",
              name: "Lapicero Bic 16 pqt",
              brand: "Bic",
              itemType: "Lapiceros",
              stockBoxes: 0,
              stockPacks: 0,
              price: 52.0,
              category: { id: "demo-cat-1", slug: "escritura", name: "Escritura", accentColor: "#f08a5d" }
            },
            {
              id: "demo-2",
              sku: "CU-LIB-SCR-CH",
              name: "Libreta Scribe Cuadro CH",
              brand: "Scribe",
              itemType: "Cuadro CH",
              stockBoxes: 0,
              stockPacks: 0,
              price: 26.5,
              category: { id: "demo-cat-2", slug: "cuadernos", name: "Cuadernos", accentColor: "#2d82c7" }
            },
            {
              id: "demo-3",
              sku: "AR-AQU-VAN-REC",
              name: "Acuarela Van Gogh Rectangular",
              brand: "Van Gogh",
              itemType: "Rectangular",
              stockBoxes: 0,
              stockPacks: 0,
              price: 88.0,
              category: { id: "demo-cat-3", slug: "arte-manualidades", name: "Arte y Manualidades", accentColor: "#5cb85c" }
            },
            {
              id: "demo-4",
              sku: "GE-GEO-BAC-FLEX",
              name: "Juego Geométrico Baco Flexible PQÑ",
              brand: "Baco",
              itemType: "Flexible",
              sizeLabel: "PQÑ",
              stockBoxes: 0,
              stockPacks: 0,
              price: 34.0,
              category: { id: "demo-cat-4", slug: "geometria", name: "Geometría", accentColor: "#8e6cff" }
            }
          ] as Product[],
    [products]
  );

  const productsNeedingReorder = useMemo<Product[]>(() => [], []);

  const promoBanners = [
    {
      title: "Surtimos tu negocio",
      subtitle: "Con artículos escolares y de oficina",
      image: assetUrl("/assets/Surtimos%20tu%20negocio.jpg"),
      cta: "Cotiza tu pedido"
    },
    {
      title: "Surtimos tu oficina",
      subtitle: "Entrega, volumen y marcas confiables",
      image: assetUrl("/assets/Surtimos%20tu%20oficina.jpg"),
      cta: "Ver catálogo"
    }
  ];

  return (
    <div className="page">
      {toast.visible ? (
        <div className="app-toast" role="status" aria-live="polite">
          {toast.message}
        </div>
      ) : null}
      {sessionLoading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
          <p>Cargando...</p>
        </div>
      ) : !sessionUser ? (
        <AuthModal
          open={true}
          mode={authMode}
          role={authRole}
          form={authForm}
          saving={authSaving}
          error={authError}
          onClose={() => {}}
          onModeChange={setAuthMode}
          onRoleChange={setAuthRole}
          onFieldChange={(field, value) => setAuthForm((current) => ({ ...current, [field]: value }))}
          onSubmit={handleAuthSubmit}
        />
      ) : (
        <>
          <header className="topbar">
            <div className="brandmark">
              <div className="brandmark__icon">SP</div>
              <div>
                <p>super_papeleria</p>
                <span>Papelería Central</span>
              </div>
            </div>

            <nav className="topnav" aria-label="Principal">
              <a href="#categorias">Categorías</a>
              <a href="#promos">Promociones</a>
              <a href="#destacados">Destacados</a>
              <a href="#catalogo">Catálogo</a>
            </nav>

            <div className="topbar__meta">
              <span className="topbar__total">${cartTotal.toFixed(2)}</span>
              <span className="cart-badge">{cartCount}</span>
              {sessionUser ? (
                <span className={`auth-pill ${sessionUser.role === "admin" ? "auth-pill--admin" : "auth-pill--customer"}`}>
                  {sessionUser.name} · {sessionUser.role === "admin" ? "Admin" : "Cliente"}
                </span>
              ) : null}
              <button className="btn btn--primary btn--tiny" type="button" onClick={() => setCartOpen(true)}>
                Carrito
              </button>
              {sessionUser ? (
                <button className="btn btn--ghost btn--tiny" type="button" onClick={logout}>
                  Salir
                </button>
              ) : null}
            </div>
          </header>

            <section className="account-strip">
              <div>
                <p className="account-strip__eyebrow">Acceso seguro</p>
                <h2>{sessionUser ? `Bienvenido, ${sessionUser.name}` : "Entra como cliente o administrador"}</h2>
                <p>
                  {sessionUser
                    ? sessionUser.role === "admin"
                      ? "Tienes acceso al panel de administración para editar, crear y eliminar productos."
                      : "Tu sesión de cliente está activa para compras y futuras funciones personalizadas."
                    : "Regístrate o inicia sesión para continuar."}
                </p>
              </div>

              <div className="account-strip__actions">
                <button className="btn btn--ghost" type="button" onClick={() => setAuthOpen(true)}>
                  Cambiar cuenta
                </button>
                <button className="btn btn--primary" type="button" onClick={() => setCartOpen(true)}>
                  Ver carrito
                </button>
              </div>
            </section>

          <>
            <header className="hero">
              <div className="hero__shine" />
              <div className="hero__layout">
                <div className="hero__copy">
                  <p className="hero__eyebrow">Inventario inteligente</p>
                  <h1>Papelería Central</h1>
                  <p className="hero__text">
                    Gestiona escritura, cuadernos, arte, geométrica, papel, oficina y adhesivos en un solo panel limpio y robusto.
                  </p>

                  <div className="hero__actions">
                    <a className="hero__button hero__button--primary" href="#catalogo">
                      Explorar productos
                    </a>
                    <a className="hero__button" href="#promos">
                      Ver promociones
                    </a>
                  </div>
                </div>

                <div className="hero__carousel">
                  <HeroCarousel skus={showcaseCards.slice(0, 6).map((p) => p.sku)} />
                </div>
              </div>
            </header>

            <section className="promo-grid" id="promos">
              {promoBanners.map((banner) => (
                <article className="promo-card" key={banner.title}>
                  <div className="promo-card__copy">
                    <h2>{banner.title}</h2>
                    <p>{banner.subtitle}</p>
                  </div>
                  <img src={banner.image} alt={banner.title} className="promo-card__image" />
                </article>
              ))}
            </section>

            <section className="filters" aria-label="Filtros de búsqueda">
              <div className="search-box">
                <label htmlFor="search">Buscar</label>
                <input
                  id="search"
                  placeholder="SKU, nombre o marca"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <div className="brand-box">
                <label htmlFor="brand">Marca</label>
                <select id="brand" value={brand} onChange={(event) => setBrand(event.target.value)}>
                  <option value="">Todas</option>
                  {brands.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="categories" id="categorias">
              <button
                className={!activeCategory ? "chip chip--active" : "chip"}
                onClick={() => setActiveCategory("")}
                type="button"
              >
                Todas
              </button>

              {categories.map((category) => (
                <button
                  key={category.id}
                  className={activeCategory === category.slug ? "chip chip--active" : "chip"}
                  style={{ "--chip": category.accentColor } as CSSProperties}
                  onClick={() => setActiveCategory(category.slug)}
                  type="button"
                >
                  {category.name}
                  <span>{category._count?.products ?? 0}</span>
                </button>
              ))}
            </section>

            {error ? <p className="alert">{error} Mostrando contenido de ejemplo mientras responde la API.</p> : null}

            {/* sección de destacados removida por petición del usuario */}

            <main className="grid" id="catalogo">
              {loading
                ? Array.from({ length: 6 }).map((_, index) => <article className="card card--skeleton" key={index} />)
                : showcaseCards.map((product, index) => (
                    <article className="card" key={product.id} style={{ animationDelay: `${index * 40}ms` }}>
                      <div className="card__top">
                        <span className="badge">{product.sku}</span>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          {(() => {
                            const availableBoxes = getAvailableBoxes(product);
                            if (availableBoxes <= 0) {
                              return <span className="badge" style={{ backgroundColor: '#dc2626', color: 'white' }}>AGOTADO</span>;
                            }
                            if (availableBoxes === 1) {
                              return <span className="badge" style={{ backgroundColor: '#f59e0b', color: 'white' }}>Solo queda 1 caja</span>;
                            }
                            return null;
                          })()}
                          <span className="price">${product.price.toFixed(2)}</span>
                        </div>
                      </div>

                      <div className="card__imgwrap">
                        <img
                          className="card__img"
                          src={productImageUrl(product.sku)}
                          alt={product.name}
                          onError={(event) => {
                            event.currentTarget.src = assetUrl("/assets/product-placeholder.svg");
                          }}
                        />
                      </div>

                      <h3>{product.name}</h3>
                      <p className="meta">{product.brand}</p>
                      <p className="meta">{product.category?.name}</p>

                      <ul>
                        {product.itemType ? <li>Tipo: {product.itemType}</li> : null}
                        {product.sizeLabel ? <li>Tamano: {product.sizeLabel}</li> : null}
                        {product.colorLabel ? <li>Color: {product.colorLabel}</li> : null}
                        {product.unitsPerPack ? <li>Unidades por paquete: {product.unitsPerPack}</li> : null}
                        {product.packsPerBox ? <li>Paquetes por caja: {product.packsPerBox}</li> : null}
                        <li className="stock-info">
                          {(() => {
                            const availableBoxes = getAvailableBoxes(product);
                            if (availableBoxes === 0) {
                              return '❌ AGOTADO';
                            }
                            if (availableBoxes === 1) {
                              return '⚠️ Solo queda 1 caja';
                            }
                            return `📦 Stock: ${availableBoxes} cajas`;
                          })()}
                        </li>
                        {/* Min/Max ocultos por petición del usuario */}
                      </ul>
                      <div className="card__actions">
                        {sessionUser?.role === 'customer' ? (
                          (() => {
                            const availableBoxes = getAvailableBoxes(product);
                              if (availableBoxes <= 0) {
                                return null;
                              }
                              return (
                                <button
                                  className="btn btn--ghost"
                                  onClick={() => addToCart(product)}
                                >
                                  Agregar al carrito
                                </button>
                              );
                          })()
                        ) : null}
                      </div>
                    </article>
                  ))}
            </main>

            {canManageProducts ? (
              <section className="admin-panel" id="admin">
                <div className="section-head">
                  <div>
                    <p className="section-head__eyebrow">Panel admin</p>
                    <h2>Gestiona productos desde aquí</h2>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                    <p className="section-head__text">Crear, editar y eliminar productos con la sesión de administrador activa.</p>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn" onClick={() => handleRandomizeStock(0, 2)}>Randomizar stock (0-2)</button>
                    </div>
                  </div>
                </div>

                <form className="admin-form" onSubmit={saveProduct}>
                  <div className="admin-form__head">
                    <h3>{editingProductId ? "Editar producto" : "Nuevo producto"}</h3>
                    <button className="btn btn--ghost btn--tiny" type="button" onClick={() => resetProductForm(categories[0]?.slug ?? "")}>
                      Limpiar
                    </button>
                  </div>

                  {productError ? <p className="alert">{productError}</p> : null}

                  <div className="admin-form__grid">
                    <label>
                      SKU
                      <input value={productForm.sku} onChange={(event) => setProductForm((current) => ({ ...current, sku: event.target.value }))} />
                    </label>
                    <label>
                      Nombre
                      <input value={productForm.name} onChange={(event) => setProductForm((current) => ({ ...current, name: event.target.value }))} />
                    </label>
                    <label>
                      Marca
                      <input value={productForm.brand} onChange={(event) => setProductForm((current) => ({ ...current, brand: event.target.value }))} />
                    </label>
                    <label>
                      Categoría
                      <select value={productForm.categorySlug} onChange={(event) => setProductForm((current) => ({ ...current, categorySlug: event.target.value }))}>
                        <option value="">Selecciona una categoría</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.slug}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tipo
                      <input value={productForm.itemType} onChange={(event) => setProductForm((current) => ({ ...current, itemType: event.target.value }))} />
                    </label>
                    <label>
                      Tamaño
                      <input value={productForm.sizeLabel} onChange={(event) => setProductForm((current) => ({ ...current, sizeLabel: event.target.value }))} />
                    </label>
                    <label>
                      Color
                      <input value={productForm.colorLabel} onChange={(event) => setProductForm((current) => ({ ...current, colorLabel: event.target.value }))} />
                    </label>
                    <label>
                      Unidades por paquete
                      <input type="number" min="0" value={productForm.unitsPerPack} onChange={(event) => setProductForm((current) => ({ ...current, unitsPerPack: event.target.value }))} />
                    </label>
                    <label>
                      Paquetes por caja
                      <input type="number" min="0" value={productForm.packsPerBox} onChange={(event) => setProductForm((current) => ({ ...current, packsPerBox: event.target.value }))} />
                    </label>
                    <label>
                      Precio
                      <input type="number" min="0" step="0.01" value={productForm.price} onChange={(event) => setProductForm((current) => ({ ...current, price: event.target.value }))} />
                    </label>
                    <label>
                      Stock cajas
                      <input type="number" min="0" max="2" value={productForm.stockBoxes} onChange={(event) => setProductForm((current) => ({ ...current, stockBoxes: event.target.value }))} />
                      <small>Máximo 2 cajas.</small>
                    </label>
                    <label>
                      Stock paquetes
                      <input type="number" min="0" value={productForm.stockPacks} onChange={(event) => setProductForm((current) => ({ ...current, stockPacks: event.target.value }))} />
                    </label>
                  </div>

                  <div className="admin-form__actions">
                    <button className="btn btn--primary" type="submit" disabled={productSaving}>
                      {productSaving ? "Guardando..." : editingProductId ? "Actualizar producto" : "Crear producto"}
                    </button>
                    <button className="btn btn--ghost" type="button" onClick={() => resetProductForm(categories[0]?.slug ?? "")}>
                      Cancelar edición
                    </button>
                  </div>
                </form>

                {productsNeedingReorder.length > 0 && (
                  <div style={{ marginTop: '2rem', padding: '1.5rem', backgroundColor: 'rgba(255, 193, 7, 0.1)', border: '1px solid #ffc107', borderRadius: '8px' }}>
                    <h3 style={{ color: '#ff9800', marginBottom: '1rem' }}>⚠️ Productos que necesitan reorden</h3>
                    <div style={{ display: 'grid', gap: '0.75rem' }}>
                      {productsNeedingReorder.map(product => (
                        <div key={product.id} style={{ padding: '0.75rem', backgroundColor: 'rgba(255, 255, 255, 0.5)', borderRadius: '4px', fontSize: '0.875rem' }}>
                          <strong>{product.name}</strong> ({product.sku})
                          <br />
                          <small>Stock actual: {product.stockBoxes} cajas</small>
                          {hasLowBoxStock(product) ? (
                            <>
                              <br />
                              <small style={{ color: '#b45309', fontWeight: 600 }}>Solo queda 1 caja</small>
                            </>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="admin-list">
                  {showcaseCards.map((product) => (
                    <article className="admin-list__item" key={product.id}>
                      <div>
                        <strong>{product.name}</strong>
                        <p>{product.sku} · {product.brand}</p>
                      </div>
                      <div className="admin-list__actions">
                        <button className="btn btn--ghost btn--tiny" type="button" onClick={() => startEditProduct(product)}>
                          Editar
                        </button>
                        <button className="btn btn--danger btn--tiny" type="button" onClick={() => removeProduct(product)}>
                          Eliminar
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
          </>

          <CartDrawer
            open={cartOpen}
            items={cartItems}
            onClose={() => setCartOpen(false)}
            onQty={changeQty}
            onClear={clearCart}
            onCheckout={() => { setCartOpen(false); setCheckoutOpen(true); }}
            products={products}
            onRemove={(sku, unit) => setCartItems((prev) => prev.filter((x) => !(x.sku === sku && (x.unit || 'box') === (unit || 'box'))))}
          />

          <CheckoutModal
            open={checkoutOpen}
            onClose={() => setCheckoutOpen(false)}
            onSubmit={processCheckout}
            loading={checkoutLoading}
            total={cartTotal}
          />

          <SuccessModal
            open={successOpen}
            order={successOrder}
            onClose={() => setSuccessOpen(false)}
          />

          <AuthModal
            open={authOpen}
            mode={authMode}
            role={authRole}
            form={authForm}
            saving={authSaving}
            error={authError}
            onClose={() => setAuthOpen(false)}
            onModeChange={setAuthMode}
            onRoleChange={setAuthRole}
            onFieldChange={(field, value) => setAuthForm((current) => ({ ...current, [field]: value }))}
            onSubmit={handleAuthSubmit}
          />
        </>
      )}
    </div>
  );
}

function HeroCarousel({ skus = [] }: { skus?: string[] }) {
  const productSlides = skus.map((sku) => productImageUrl(sku));
  const slides = [assetUrl("/assets/Papeler%C3%ADa%20Central.jpg"), ...productSlides];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 3500);

    return () => {
      clearInterval(t);
    };
  }, []);

  return (
    <div className="hero__carousel-inner">
      {slides.map((src, i) => (
        <img
          key={src}
          src={src}
          alt={`Hero ${i + 1}`}
          className={"hero__slide" + (i === index ? " hero__slide--active" : "")}
        />
      ))}
    </div>
  );
}

function CartDrawer({
  open,
  items,
  onClose,
  onQty,
  onClear,
  onCheckout,
  products,
  onRemove
}: {
  open: boolean;
  items: Array<{ sku: string; name: string; price: number; qty: number; productId: string; unit?: 'box' | 'pack' }>;
  onClose: () => void;
  onQty: (sku: string, qty: number, unit?: 'box' | 'pack') => void;
  onClear: () => void;
  onCheckout: () => void;
  products: Product[];
  onRemove: (sku: string, unit?: 'box' | 'pack') => void;
}) {
  const total = items.reduce((s, it) => {
    const product = products.find((p) => p.id === it.productId);
    const packsPerBox = product?.packsPerBox || 1;
    // `price` is price-per-box; derive unit price for pack when needed
    const unitPrice = (it.unit === 'box') ? it.price : it.price / packsPerBox;
    return s + unitPrice * it.qty;
  }, 0);

  const [editMap, setEditMap] = useState<Record<string, string>>({});

  useEffect(() => {
    // sync edits when items change (e.g., after checkout)
    const map: Record<string, string> = {};
    items.forEach((it) => {
      const key = `${it.sku}-${(it as any).unit || 'box'}`;
      map[key] = String(it.qty);
    });
    setEditMap(map);
  }, [items]);

  if (!open) {
    return null;
  }

  return (
    <div className="cart-drawer cart-drawer--open" role="dialog" aria-modal="true" aria-label="Carrito de compras">
      <div className="cart-drawer__panel">
        <div className="cart-drawer__head">
          <h3>Carrito</h3>
          <button className="btn btn--icon" onClick={onClose} aria-label="Cerrar carrito">×</button>
        </div>

        <div className="cart-drawer__body">
          {items.length === 0 ? (
            <p className="muted">Tu carrito está vacío.</p>
          ) : (
            items.map((it) => (
              <div key={`${it.sku}-${it.unit || 'box'}`} className="cart-item">
                <div className="cart-item__info">
                  <strong>{it.name}</strong>
                  <small className="muted">{it.sku}</small>
                </div>
                <div className="cart-item__controls">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="number"
                      min={0}
                      value={editMap[`${it.sku}-${(it as any).unit || 'box'}`] ?? String(it.qty)}
                      onChange={(e) => {
                        const key = `${it.sku}-${(it as any).unit || 'box'}`;
                        setEditMap((prev) => ({ ...prev, [key]: e.target.value }));
                      }}
                      onBlur={(e) => {
                        const key = `${it.sku}-${(it as any).unit || 'box'}`;
                        const parsed = Number(editMap[key] ?? e.currentTarget.value) || 0;
                        onQty(it.sku, Math.max(0, parsed), (it as any).unit || 'box');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const key = `${it.sku}-${(it as any).unit || 'box'}`;
                          const parsed = Number(editMap[key] ?? (e.target as HTMLInputElement).value) || 0;
                          onQty(it.sku, Math.max(0, parsed), (it as any).unit || 'box');
                        }
                      }}
                      style={{ width: 72 }}
                    />
                    <select
                      value={(it as any).unit || 'box'}
                      onChange={(e) => onQty(it.sku, it.qty, e.target.value as 'box' | 'pack')}
                      style={{ padding: '4px 6px', fontSize: '0.875rem' }}
                    >
                      <option value="box">Caja</option>
                      <option value="pack">Paquete</option>
                    </select>
                  </div>
                  <div className="cart-item__price">${(() => {
                    const product = products.find((p) => p.id === it.productId);
                    const packsPerBox = product?.packsPerBox || 1;
                    const unitPrice = (it.unit === 'box') ? it.price : it.price / packsPerBox;
                    return (unitPrice * it.qty).toFixed(2);
                  })()}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button className="btn btn--ghost btn--tiny" onClick={() => onRemove(it.sku, (it as any).unit || 'box')} aria-label={`Eliminar ${it.name}`}>
                    🗑
                  </button>
                </div>

              </div>
            ))
          )}
        </div>

        <div className="cart-drawer__foot">
          <div className="cart-drawer__total">Total: <strong>${total.toFixed(2)}</strong></div>
          <div className="cart-drawer__actions">
            <button className="btn" onClick={onClear}>Vaciar</button>
            <button className="btn btn--primary" onClick={onCheckout} disabled={items.length === 0}>
              Pagar
            </button>
          </div>
        </div>
      </div>
      <div className="cart-drawer__backdrop" onClick={onClose} />
    </div>
  );
}

function CheckoutModal({
  open,
  onClose,
  onSubmit,
  loading,
  total,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, email: string, phone: string) => void;
  loading: boolean;
  total: number;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      alert('Por favor completa nombre y email');
      return;
    }
    onSubmit(name, email, phone);
    setName('');
    setEmail('');
    setPhone('');
  };

  return (
    <div className="checkout-modal" role="dialog" aria-modal="true" aria-label="Checkout">
      <div className="checkout-modal__content">
        <div className="checkout-modal__head">
          <h2>Confirmación de Orden</h2>
          <button className="btn btn--icon" onClick={onClose} aria-label="Cerrar">×</button>
        </div>

        <form onSubmit={handleSubmit} className="checkout-modal__form">
          <div className="form-group">
            <label htmlFor="name">Nombre del cliente *</label>
            <input
              id="name"
              type="text"
              placeholder="Tu nombre"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="email">Email *</label>
            <input
              id="email"
              type="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="phone">Teléfono</label>
            <input
              id="phone"
              type="tel"
              placeholder="+57 300 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={loading}
            />
            <small className="muted">Incluye código de país (p. ej. +57). Si lo omites, se asumirá +57.</small>
          </div>

          <div className="checkout-modal__summary">
            <p><strong>Total a pagar:</strong> ${total.toFixed(2)}</p>
            <small className="muted">Se agregará IVA (16%) en la confirmación</small>
          </div>

          <div className="checkout-modal__actions">
            <button type="button" className="btn" onClick={onClose} disabled={loading}>Cancelar</button>
            <button type="submit" className="btn btn--primary" disabled={loading}>
              {loading ? 'Procesando...' : 'Confirmar Orden'}
            </button>
          </div>
        </form>
      </div>
      <div className="checkout-modal__backdrop" onClick={onClose} />
    </div>
  );
}

function AuthModal({
  open,
  mode,
  role,
  form,
  saving,
  error,
  onClose,
  onModeChange,
  onRoleChange,
  onFieldChange,
  onSubmit
}: {
  open: boolean;
  mode: AuthMode;
  role: AuthRole;
  form: AuthFormState;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onModeChange: (mode: AuthMode) => void;
  onRoleChange: (role: AuthRole) => void;
  onFieldChange: (field: keyof AuthFormState, value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  if (!open) {
    return null;
  }

  return (
    <div className="auth-modal" role="dialog" aria-modal="true" aria-label="Acceso de usuarios">
      <div className="auth-modal__panel">
        <div className="auth-modal__head">
          <div>
            <p className="auth-modal__eyebrow">{mode === "register" ? "Crear cuenta" : "Iniciar sesión"}</p>
            <h2>{role === "admin" ? "Acceso de administrador" : "Acceso de cliente"}</h2>
          </div>
          <button className="btn btn--icon" type="button" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="auth-modal__tabs">
          <button className={mode === "login" ? "chip chip--active" : "chip"} type="button" onClick={() => onModeChange("login")}>
            Ingresar
          </button>
          <button className={mode === "register" ? "chip chip--active" : "chip"} type="button" onClick={() => onModeChange("register")}>
            Registrarse
          </button>
        </div>

        <div className="auth-modal__roles">
          <button className={role === "customer" ? "chip chip--active" : "chip"} type="button" onClick={() => onRoleChange("customer")}>
            Cliente
          </button>
          <button className={role === "admin" ? "chip chip--active" : "chip"} type="button" onClick={() => onRoleChange("admin")}>
            Administrador
          </button>
        </div>

        <form className="auth-modal__form" onSubmit={onSubmit}>
          {mode === "register" ? (
            <label>
              Nombre
              <input value={form.name} onChange={(event) => onFieldChange("name", event.target.value)} />
            </label>
          ) : null}

          <label>
            Correo electrónico
            <input type="email" value={form.email} onChange={(event) => onFieldChange("email", event.target.value)} />
          </label>

          <label>
            Contraseña
            <input type="password" value={form.password} onChange={(event) => onFieldChange("password", event.target.value)} />
          </label>

          {mode === "register" ? (
            <label>
              Confirmar contraseña
              <input type="password" value={form.confirmPassword} onChange={(event) => onFieldChange("confirmPassword", event.target.value)} />
            </label>
          ) : null}

          {error ? <p className="alert">{error}</p> : null}

          <div className="auth-modal__footnote">
            {role === "admin"
              ? "La cuenta se registrará directamente como administrador."
              : "La cuenta de cliente puede registrarse sin clave adicional."}
          </div>

          <div className="auth-modal__actions">
            <button className="btn btn--ghost" type="button" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button className="btn btn--primary" type="submit" disabled={saving}>
              {saving ? "Procesando..." : mode === "register" ? "Crear cuenta" : "Entrar"}
            </button>
          </div>
        </form>
      </div>
      <div className="auth-modal__backdrop" onClick={onClose} />
    </div>
  );
}

function SuccessModal({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: any;
  onClose: () => void;
}) {
  const [sendingLoading, setSendingLoading] = useState(false);
  const [sendEmailAddress, setSendEmailAddress] = useState(order?.customerEmail || '');

  useEffect(() => {
    setSendEmailAddress(order?.customerEmail || '');
  }, [order]);

  if (!open || !order) return null;

  const handleDownloadPDF = async () => {
    try {
      await downloadReceiptPDF({
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        customerPhone: order.customerPhone,
        items: order.items,
        subtotal: order.subtotal,
        tax: order.tax,
        total: order.total,
        date: new Date(),
      });
    } catch (err) {
      alert(`Error descargando PDF: ${err}`);
    }
  };

  const handleSendEmail = async () => {
    const recipient = (sendEmailAddress || '').trim();
    if (!recipient) {
      alert('Ingresa un email válido.');
      return;
    }

    setSendingLoading(true);
    try {
      const result = await sendReceiptViaEmail(order.orderNumber, recipient);

      if (result.success) {
        alert('¡Nota enviada por email!');
      } else {
        alert(result.message);
      }
    } catch (err) {
      alert(`Error: ${err}`);
    } finally {
      setSendingLoading(false);
    }
  };

  return (
    <div className="success-modal" role="dialog" aria-modal="true" aria-label="Orden confirmada">
      <div className="success-modal__content">
        <div className="success-modal__icon">✓</div>
        <h2>¡Orden Confirmada!</h2>
        
        <div className="success-modal__details">
          <p><strong>Número de Orden:</strong> {order.orderNumber}</p>
          <p><strong>Total:</strong> ${order.total.toFixed(2)} (incluye IVA 16%)</p>
          <p><strong>Cantidad de productos:</strong> {order.items.length}</p>
        </div>

        <div className="success-modal__actions">
          <button className="btn btn--primary" onClick={handleDownloadPDF}>
            📥 Descargar PDF
          </button>

          <div style={{ display: 'flex', gap: 8, marginTop: 12, width: '100%', alignItems: 'center' }}>
            <input
              type="email"
              placeholder="Email destino"
              value={sendEmailAddress}
              onChange={(e) => setSendEmailAddress(e.target.value)}
              style={{ flex: 1, padding: '8px 10px', borderRadius: 6 }}
            />
            <button
              className="btn btn--accent"
              onClick={handleSendEmail}
              disabled={sendingLoading}
              style={{ whiteSpace: 'nowrap' }}
            >
              {sendingLoading ? '⏳ Enviando...' : '✉️ Enviar por Email'}
            </button>
          </div>

          <button className="btn" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <p className="success-modal__footer">
          Se ha enviado un resumen a: <strong>{order.customerEmail}</strong>
        </p>
      </div>
      <div className="success-modal__backdrop" onClick={onClose} />
    </div>
    );
  }
