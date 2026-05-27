# Papeleria Central - Sistema Fullstack

Proyecto completo de gestión de papelería con categorías de productos, desarrollado con Node.js, Express, Prisma, SQL Server, React y Vite.

> Nuevo backend Django para despliegue en Render: [django_backend/](django_backend/) y [render.yaml](render.yaml).

## 📁 Estructura

```
papeleria/
├── backend/           # API Express + Prisma
│   ├── src/          # Código TypeScript
│   ├── prisma/       # Migraciones y seed
│   ├── dist/         # Build compilado
│   └── package.json
├── django_backend/    # API Django lista para Render
│   ├── catalog/       # Modelos, vistas y seed demo
│   └── papeleria_django/
├── frontend/         # React + Vite
│   ├── src/         # Componentes React + estilos
│   ├── index.html
│   └── package.json
├── render.yaml        # Blueprint de despliegue para el backend Django
└── package.json      # Scripts monorepo
```

## 🚀 Inicio Rápido

### 1. Levantar todo en modo desarrollo
```bash
npm run dev
```

Esto abre en paralelo:
- **API**: `http://localhost:4000/api`  
- **Frontend**: `http://localhost:5173` o el puerto que Vite asigne en tu equipo

### 2. Comandos individuales
```bash
npm run dev:backend    # Solo API
npm run dev:frontend   # Solo Frontend
npm run seed           # Repuebla la base de datos con el catálogo actual
```

### 3. Build para producción
```bash
npm run build
```

## 📚 Categorías de Productos

El proyecto viene precargado con 7 categorías de papelería:

- **Escritura**: Lapiceros, lápices, colores (Punto, HB, etc.)
- **Cuadernos**: Libretas, blocks (Cuadro CH, cuadriculado, etc.)
- **Arte y Manualidades**: Acuarelas, pinturas acrílicas
- **Geometría**: Juegos geométricos, tijeras, instrumentos
- **Papel**: Hojas, cartulinas (Carta, mixta, etc.)
- **Oficina**: Clips, grapas, cinta adhesiva
- **Adhesivos**: Lápiz adhesivo, silicón, cintas

Se incluyen **36 productos** cargados a partir de tu catálogo base.

## 📡 Endpoints API

```
GET  /api/health                    → Verifica estado del servidor
GET  /api/categories                → Lista todas las categorías
GET  /api/categories/:slug/products → Productos de una categoría
GET  /api/products                  → Buscar productos
POST /api/products                  → Crear producto (admin)
```

**Parámetros de búsqueda disponibles:**
- `search`: Buscar por nombre, SKU o marca
- `category`: Filtrar por slug de categoría
- `brand`: Filtrar por marca

## 🛠️ Stack Técnico

### Backend
- **Express.js 5**: Framework web
- **Prisma 7**: ORM y migraciones
- **SQL Server**: Base de datos principal
- **TypeScript**: Tipado estático
- **Zod**: Validación de esquemas
- **Helmet**: Seguridad HTTP
- **CORS**: Control de origen

### Frontend
- **React 19**: Librería UI
- **Vite**: Build tool ultrarrápido
- **Axios**: Cliente HTTP
- **TypeScript**: Tipado
- **CSS moderno**: Gradientes, CSS Grid, animaciones

## 🎨 UI Características

✨ Diseño elegante y moderno  
📱 Totalmente responsive  
🎯 Filtros por categoría, marca y búsqueda  
⚡ Carga rápida con animaciones  
🎨 Esquema de colores por categoría  

## 🔧 Scripts Disponibles

```bash
npm run dev              # Inicia API y Frontend en paralelo
npm run build            # Compila backend y frontend
npm run seed            # Repobla la base de datos
npm run dev:backend     # API solamente
npm run dev:frontend    # Frontend solamente
```

## 📝 Notas de Desarrollo

- **Database**: SQL Server a través de `DATABASE_URL`
- **Migraciones**: `backend/prisma/migrations/`
- **Seed inicial**: `backend/prisma/seed.mjs`
- **Script SSMS**: `backend/sqlserver/init.sql`

### Backend Django para Render

- La API equivalente está en `django_backend/`.
- El comando de carga inicial es `python manage.py seed_demo`.
- Render usa `render.yaml` con `gunicorn papeleria_django.wsgi:application`.
- Para el frontend, define `VITE_API_URL` apuntando al dominio del servicio Django.

### Frontend en Render

- El frontend se despliega como sitio estático desde `frontend/`.
- El build usa `npm install && npm run build` y publica `dist/`.
- Define `VITE_API_URL` con la URL pública de la API Django antes del build.

### Frontend

- Copia `frontend/.env.example` a `frontend/.env`.
- Cambia `VITE_API_URL` por la URL pública de tu backend en Render.
- Si haces pruebas locales, déjalo en `http://localhost:4005/api`.

### Cadena de conexión

Usa una cadena compatible con SQL Server en `DATABASE_URL`, por ejemplo:

`sqlserver://localhost:1433;database=papeleria;user=sa;password=YourStrong!Passw0rd;encrypt=false;trustServerCertificate=true`

### Flujo recomendado

1. Ejecuta `backend/sqlserver/init.sql` en SQL Server Management Studio 21.
2. Copia `backend/.env.example` a `backend/.env` y ajusta usuario, contraseña y nombre de base.
3. Ejecuta `npm run seed -w backend` para cargar categorías, productos y usuarios demo.

---

**Proyecto listo para expansión:** Implementa autenticación, carrito de compras, órdenes, reportes, paneles de admin, etc.
