import sql from 'mssql';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config({ override: true });

function parseBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return ['true', '1', 'yes', 'y'].includes(String(value).trim().toLowerCase());
}

function parseConnectionString(connectionString) {
  const normalized = connectionString.trim();
  const withoutProtocol = normalized.replace(/^sqlserver:\/\//i, '');
  const parts = withoutProtocol.split(';').filter(Boolean);
  const firstPart = parts.shift() || '';
  const config = {
    server: firstPart,
    database: undefined,
    user: undefined,
    password: undefined,
    options: {
      encrypt: false,
      trustServerCertificate: true
    }
  };

  const hostPortMatch = firstPart.match(/^(?<server>[^:@/\\]+):(?<port>\d+)$/);
  if (hostPortMatch?.groups) {
    config.server = hostPortMatch.groups.server;
    config.port = Number(hostPortMatch.groups.port);
  }

  if (firstPart.includes('\\')) {
    const [server, instanceName] = firstPart.split('\\');
    config.server = server;
    config.options.instanceName = instanceName;
  }

  const authorityMatch = firstPart.match(/^(?<user>[^:@/]+)(?::(?<password>[^@/]*))?@(?<server>[^:/\\]+)(?:\\(?<instance>[^:/\\]+))?(?::(?<port>\d+))?$/);
  if (authorityMatch?.groups) {
    config.user = authorityMatch.groups.user;
    config.password = authorityMatch.groups.password;
    config.server = authorityMatch.groups.server;
    if (authorityMatch.groups.instance) {
      config.options.instanceName = authorityMatch.groups.instance;
    }
    if (authorityMatch.groups.port) {
      config.port = Number(authorityMatch.groups.port);
    }
  } else if (firstPart.includes(',')) {
    const [server, port] = firstPart.split(',');
    config.server = server;
    config.port = Number(port);
  }

  for (const part of parts) {
    const [rawKey, ...rawValueParts] = part.split('=');
    const key = rawKey.trim().toLowerCase();
    const value = rawValueParts.join('=').trim();

    if (!value) {
      continue;
    }

    if (key === 'database' || key === 'initial catalog') {
      config.database = value;
      continue;
    }

    if (key === 'user' || key === 'user id') {
      config.user = value;
      continue;
    }

    if (key === 'password') {
      config.password = value;
      continue;
    }

    if (key === 'server' || key === 'data source') {
      config.server = value;
      continue;
    }

    if (key === 'port') {
      config.port = Number(value);
      continue;
    }

    if (key === 'encrypt') {
      config.options.encrypt = parseBoolean(value, false);
      continue;
    }

    if (key === 'trustservercertificate') {
      config.options.trustServerCertificate = parseBoolean(value, true);
    }
  }

  return config;
}

const db = await new sql.ConnectionPool(parseConnectionString(process.env.DATABASE_URL)).connect();

const schemaSql = `
DROP TABLE IF EXISTS [ItemPedido];
DROP TABLE IF EXISTS [Pedido];
DROP TABLE IF EXISTS [Usuario];
DROP TABLE IF EXISTS [Producto];
DROP TABLE IF EXISTS [Categoria];

CREATE TABLE [Categoria] (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  ruta NVARCHAR(100) NOT NULL UNIQUE,
  nombre NVARCHAR(120) NOT NULL,
  colorAcento NVARCHAR(32) NOT NULL,
  creadoEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  actualizadoEn DATETIME2 NOT NULL
);

CREATE TABLE [Producto] (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  codigoSku NVARCHAR(64) NOT NULL UNIQUE,
  nombre NVARCHAR(120) NOT NULL,
  marca NVARCHAR(80) NOT NULL,
  tipoArticulo NVARCHAR(80) NULL,
  etiquetaTamano NVARCHAR(80) NULL,
  etiquetaColor NVARCHAR(80) NULL,
  unidadesPorPaquete INT NULL,
  paquetesPorCaja INT NULL,
  cajasStock INT NOT NULL DEFAULT 0,
  paquetesStock INT NOT NULL DEFAULT 0,
  stockMinimo INT NOT NULL DEFAULT 5,
  stockMaximo INT NOT NULL DEFAULT 100,
  precio DECIMAL(10,2) NOT NULL,
  categoriaId NVARCHAR(64) NOT NULL,
  creadoEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  actualizadoEn DATETIME2 NOT NULL,
  CONSTRAINT [Producto_categoriaId_fkey] FOREIGN KEY ([categoriaId]) REFERENCES [Categoria]([id]) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX [Producto_nombre_idx] ON [Producto]([nombre]);
CREATE INDEX [Producto_marca_idx] ON [Producto]([marca]);
CREATE INDEX [Producto_categoriaId_idx] ON [Producto]([categoriaId]);

CREATE TABLE [Usuario] (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  nombre NVARCHAR(120) NOT NULL,
  correo NVARCHAR(255) NOT NULL UNIQUE,
  rol NVARCHAR(20) NOT NULL DEFAULT 'customer',
  hashContrasena NVARCHAR(255) NOT NULL,
  creadoEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  actualizadoEn DATETIME2 NOT NULL
);

CREATE INDEX [Usuario_rol_idx] ON [Usuario]([rol]);
CREATE INDEX [Usuario_correo_idx] ON [Usuario]([correo]);

CREATE TABLE [Pedido] (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  numeroPedido NVARCHAR(50) NOT NULL UNIQUE,
  nombreCliente NVARCHAR(120) NOT NULL,
  correoCliente NVARCHAR(255) NOT NULL,
  telefonoCliente NVARCHAR(40) NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  impuesto DECIMAL(10,2) NOT NULL,
  total DECIMAL(10,2) NOT NULL,
  estado NVARCHAR(20) NOT NULL DEFAULT 'pending',
  notas NVARCHAR(MAX) NULL,
  creadoEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  actualizadoEn DATETIME2 NOT NULL
);

CREATE INDEX [Pedido_correoCliente_idx] ON [Pedido]([correoCliente]);
CREATE INDEX [Pedido_estado_idx] ON [Pedido]([estado]);
CREATE INDEX [Pedido_creadoEn_idx] ON [Pedido]([creadoEn]);

CREATE TABLE [ItemPedido] (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  pedidoId NVARCHAR(64) NOT NULL,
  productoId NVARCHAR(64) NOT NULL,
  cantidad INT NOT NULL,
  precioUnitario DECIMAL(10,2) NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  creadoEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT [ItemPedido_pedidoId_fkey] FOREIGN KEY ([pedidoId]) REFERENCES [Pedido]([id]) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT [ItemPedido_productoId_fkey] FOREIGN KEY ([productoId]) REFERENCES [Producto]([id]) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX [ItemPedido_pedidoId_idx] ON [ItemPedido]([pedidoId]);
CREATE INDEX [ItemPedido_productoId_idx] ON [ItemPedido]([productoId]);
`;

const categories = [
  { id: 'cat-escritura', slug: 'escritura', name: 'Escritura', accentColor: '#f08a5d' },
  { id: 'cat-cuadernos', slug: 'cuadernos', name: 'Cuadernos', accentColor: '#2d82c7' },
  { id: 'cat-arte-manualidades', slug: 'arte-manualidades', name: 'Arte y Manualidades', accentColor: '#5cb85c' },
  { id: 'cat-geometria', slug: 'geometria', name: 'Geometría', accentColor: '#8e6cff' },
  { id: 'cat-papel', slug: 'papel', name: 'Papel', accentColor: '#c78bd4' },
  { id: 'cat-oficina', slug: 'oficina', name: 'Oficina', accentColor: '#f0b34a' },
  { id: 'cat-adhesivos', slug: 'adhesivos', name: 'Adhesivos', accentColor: '#d84f70' }
];

const products = [
  { id: 'prod-es-001', sku: 'ES-LAP-BIC-16', name: 'Lapicero Bic 16 pqt', brand: 'Bic', itemType: 'Lapiceros', unitsPerPack: 16, packsPerBox: 32, price: 52.0, categorySlug: 'escritura', stockBoxes: 10, stockPacks: 5, stockMin: 5, stockMax: 50 },
  { id: 'prod-es-002', sku: 'ES-LAP-PIN-16', name: 'Lapicero Pinpoint 16 pqt', brand: 'Pinpoint', itemType: 'Lapiceros', unitsPerPack: 16, packsPerBox: 32, price: 54.5, categorySlug: 'escritura', stockBoxes: 8, stockPacks: 3, stockMin: 4, stockMax: 40 },
  { id: 'prod-es-003', sku: 'ES-LAP-DIX-12', name: 'Lápiz Dixon 12 pqt', brand: 'Dixon', itemType: 'Lápices', unitsPerPack: 12, packsPerBox: 96, price: 38.0, categorySlug: 'escritura', stockBoxes: 12, stockPacks: 8, stockMin: 10, stockMax: 60 },
  { id: 'prod-es-004', sku: 'ES-LAP-MAP-20', name: 'Lápiz Maped 20 pqt', brand: 'Maped', itemType: 'Lápices', unitsPerPack: 20, packsPerBox: 96, price: 44.0, categorySlug: 'escritura', stockBoxes: 9, stockPacks: 6, stockMin: 8, stockMax: 50 },
  { id: 'prod-es-005', sku: 'ES-COL-NOR-12', name: 'Colores Norma 12 pqt', brand: 'Norma', itemType: 'Colores', unitsPerPack: 12, packsPerBox: 96, price: 61.0, categorySlug: 'escritura', stockBoxes: 7, stockPacks: 2, stockMin: 5, stockMax: 35 },
  { id: 'prod-es-006', sku: 'ES-COL-VIV-24', name: 'Colores Vividel 24 pqt', brand: 'Vividel', itemType: 'Colores', unitsPerPack: 24, packsPerBox: 96, price: 79.0, categorySlug: 'escritura', stockBoxes: 6, stockPacks: 4, stockMin: 5, stockMax: 30 },
  { id: 'prod-cu-001', sku: 'CU-LIB-SCR-CH', name: 'Libreta Scribe Cuadro CH', brand: 'Scribe', itemType: 'Cuadro CH', unitsPerPack: 30, packsPerBox: 30, price: 26.5, categorySlug: 'cuadernos', stockBoxes: 15, stockPacks: 10, stockMin: 10, stockMax: 80 },
  { id: 'prod-cu-002', sku: 'CU-LIB-NOR-RY', name: 'Libreta Norma Raya', brand: 'Norma', itemType: 'Raya', unitsPerPack: 30, packsPerBox: 30, price: 25.0, categorySlug: 'cuadernos', stockBoxes: 12, stockPacks: 8, stockMin: 8, stockMax: 60 },
  { id: 'prod-cu-003', sku: 'CU-LIB-SCR-DRY', name: 'Libreta Scribe Doble RY', brand: 'Scribe', itemType: 'Doble RY', unitsPerPack: 30, packsPerBox: 30, price: 28.0, categorySlug: 'cuadernos', stockBoxes: 10, stockPacks: 5, stockMin: 6, stockMax: 50 },
  { id: 'prod-cu-004', sku: 'CU-LIB-NOR-BLA', name: 'Libreta Norma Blanco', brand: 'Norma', itemType: 'Blanco', unitsPerPack: 30, packsPerBox: 30, price: 29.0, categorySlug: 'cuadernos', stockBoxes: 11, stockPacks: 6, stockMin: 7, stockMax: 55 },
  { id: 'prod-cu-005', sku: 'CU-BLO-SCR-CUA', name: 'Block Scribe Cuadro cuadriculado', brand: 'Scribe', itemType: 'Cuadro cuadriculado', unitsPerPack: 60, packsPerBox: 60, price: 22.0, categorySlug: 'cuadernos', stockBoxes: 8, stockPacks: 3, stockMin: 5, stockMax: 40 },
  { id: 'prod-cu-006', sku: 'CU-BLO-NOR-RAY', name: 'Block Norma Raya', brand: 'Norma', itemType: 'Raya', unitsPerPack: 60, packsPerBox: 60, price: 21.5, categorySlug: 'cuadernos', stockBoxes: 9, stockPacks: 4, stockMin: 5, stockMax: 45 },
  { id: 'prod-ar-001', sku: 'AR-AQU-VAN-REC', name: 'Acuarela Van Gogh Rectangular', brand: 'Van Gogh', itemType: 'Rectangular', unitsPerPack: 288, packsPerBox: 288, price: 88.0, categorySlug: 'arte-manualidades', stockBoxes: 3, stockPacks: 1, stockMin: 2, stockMax: 15 },
  { id: 'prod-ar-002', sku: 'AR-AQU-PEN-CIR', name: 'Acuarela Pentel Circular', brand: 'Pentel', itemType: 'Circular', unitsPerPack: 288, packsPerBox: 288, price: 91.0, categorySlug: 'arte-manualidades', stockBoxes: 2, stockPacks: 0, stockMin: 2, stockMax: 12 },
  { id: 'prod-ar-003', sku: 'AR-ACR-VIN-PQN', name: 'Pintura Acrílica Vinci PQÑ', brand: 'Vinci', itemType: 'PQÑ', unitsPerPack: 144, packsPerBox: 144, price: 73.0, categorySlug: 'arte-manualidades', stockBoxes: 4, stockPacks: 2, stockMin: 3, stockMax: 20 },
  { id: 'prod-ar-004', sku: 'AR-ACR-POL-GRN', name: 'Pintura Acrílica Politec GRND', brand: 'Politec', itemType: 'GRND', unitsPerPack: 144, packsPerBox: 144, price: 78.0, categorySlug: 'arte-manualidades', stockBoxes: 3, stockPacks: 1, stockMin: 2, stockMax: 18 },
  { id: 'prod-ge-001', sku: 'GE-GEO-BAC-FLEX', name: 'Juego Geométrico Baco Flexible PQÑ', brand: 'Baco', itemType: 'Flexible', sizeLabel: 'PQÑ', unitsPerPack: 100, packsPerBox: 100, price: 34.0, categorySlug: 'geometria', stockBoxes: 6, stockPacks: 3, stockMin: 5, stockMax: 35 },
  { id: 'prod-ge-002', sku: 'GE-GEO-VIN-RIG', name: 'Juego Geométrico Vinci Rígido Estándar', brand: 'Vinci', itemType: 'Rígido', sizeLabel: 'Estándar', unitsPerPack: 100, packsPerBox: 100, price: 36.0, categorySlug: 'geometria', stockBoxes: 5, stockPacks: 2, stockMin: 4, stockMax: 30 },
  { id: 'prod-ge-003', sku: 'GE-TIJ-JAG-25', name: 'Tijeras Jaguar 25 pqt', brand: 'Jaguar', itemType: 'Tijeras', unitsPerPack: 25, packsPerBox: 40, price: 57.0, categorySlug: 'geometria', stockBoxes: 8, stockPacks: 5, stockMin: 6, stockMax: 40 },
  { id: 'prod-ge-004', sku: 'GE-TIJ-YAS-25', name: 'Tijeras Yasaka 25 pqt', brand: 'Yasaka', itemType: 'Tijeras', unitsPerPack: 25, packsPerBox: 40, price: 59.0, categorySlug: 'geometria', stockBoxes: 7, stockPacks: 4, stockMin: 5, stockMax: 38 },
  { id: 'prod-pa-001', sku: 'PA-HOJ-SCR-CAR', name: 'Hojas Scribe Carta Blanca', brand: 'Scribe', itemType: 'Hojas', sizeLabel: 'Carta', colorLabel: 'Blanca', unitsPerPack: 500, packsPerBox: 10, price: 122.0, categorySlug: 'papel', stockBoxes: 5, stockPacks: 2, stockMin: 3, stockMax: 25 },
  { id: 'prod-pa-002', sku: 'PA-HOJ-XER-OFI', name: 'Hojas Xerox Oficio Mixta', brand: 'Xerox', itemType: 'Hojas', sizeLabel: 'Oficio', colorLabel: 'Mixta', unitsPerPack: 500, packsPerBox: 10, price: 126.0, categorySlug: 'papel', stockBoxes: 4, stockPacks: 1, stockMin: 2, stockMax: 20 },
  { id: 'prod-pa-003', sku: 'PA-HOJ-SCR-DC', name: 'Hojas Scribe Doble Carta Blanca', brand: 'Scribe', itemType: 'Hojas', sizeLabel: 'Doble Carta', colorLabel: 'Blanca', unitsPerPack: 500, packsPerBox: 10, price: 131.0, categorySlug: 'papel', stockBoxes: 3, stockPacks: 0, stockMin: 2, stockMax: 18 },
  { id: 'prod-pa-004', sku: 'PA-CAR-IMP-BLA', name: 'Cartulina Imperial Blanca', brand: 'Imperial', itemType: 'Cartulinas', colorLabel: 'Blanca', unitsPerPack: 25, packsPerBox: 25, price: 69.0, categorySlug: 'papel', stockBoxes: 10, stockPacks: 8, stockMin: 8, stockMax: 50 },
  { id: 'prod-pa-005', sku: 'PA-CAR-FAC-MIX', name: 'Cartulina Facia Mixta', brand: 'Facia', itemType: 'Cartulinas', colorLabel: 'Mixta', unitsPerPack: 25, packsPerBox: 25, price: 72.0, categorySlug: 'papel', stockBoxes: 9, stockPacks: 6, stockMin: 7, stockMax: 48 },
  { id: 'prod-of-001', sku: 'OF-CLI-ACO-GRI', name: 'Clips Aco Gris', brand: 'Aco', itemType: 'Clips', colorLabel: 'Gris', unitsPerPack: 200, packsPerBox: 20, price: 18.5, categorySlug: 'oficina', stockBoxes: 20, stockPacks: 10, stockMin: 15, stockMax: 100 },
  { id: 'prod-of-002', sku: 'OF-CLI-PAP-MIX', name: 'Clips Paperclips Mixta', brand: 'Paperclips', itemType: 'Clips', colorLabel: 'Mixta', unitsPerPack: 200, packsPerBox: 20, price: 19.0, categorySlug: 'oficina', stockBoxes: 18, stockPacks: 8, stockMin: 12, stockMax: 90 },
  { id: 'prod-of-003', sku: 'OF-GRA-MAR-1000', name: 'Grapa Marvel 1000', brand: 'Marvel', itemType: 'Grapa', unitsPerPack: 1000, packsPerBox: 20, price: 24.0, categorySlug: 'oficina', stockBoxes: 12, stockPacks: 5, stockMin: 10, stockMax: 70 },
  { id: 'prod-of-004', sku: 'OF-GRA-PET-1000', name: 'Grapa Petrus 1000', brand: 'Petrus', itemType: 'Grapa', unitsPerPack: 1000, packsPerBox: 20, price: 25.5, categorySlug: 'oficina', stockBoxes: 11, stockPacks: 4, stockMin: 9, stockMax: 65 },
  { id: 'prod-ad-001', sku: 'AD-LAP-DIX-PQN', name: 'Lápiz Adhesivo Dixon PQÑ', brand: 'Dixon', itemType: 'Lápiz adhesivo', sizeLabel: 'PQÑ', unitsPerPack: 12, packsPerBox: 30, price: 31.0, categorySlug: 'adhesivos', stockBoxes: 8, stockPacks: 4, stockMin: 6, stockMax: 40 },
  { id: 'prod-ad-002', sku: 'AD-LAP-PRI-MED', name: 'Lápiz Adhesivo Pritt MED', brand: 'Pritt', itemType: 'Lápiz adhesivo', sizeLabel: 'MED', unitsPerPack: 12, packsPerBox: 30, price: 33.0, categorySlug: 'adhesivos', stockBoxes: 7, stockPacks: 3, stockMin: 5, stockMax: 38 },
  { id: 'prod-ad-003', sku: 'AD-LAP-PRI-GRN', name: 'Lápiz Adhesivo Pritt GRN', brand: 'Pritt', itemType: 'Lápiz adhesivo', sizeLabel: 'GRN', unitsPerPack: 12, packsPerBox: 30, price: 35.0, categorySlug: 'adhesivos', stockBoxes: 6, stockPacks: 2, stockMin: 4, stockMax: 35 },
  { id: 'prod-ad-004', sku: 'AD-SIL-OD-PQN', name: 'Silicón Office Depot PQÑ', brand: 'Office Depot', itemType: 'Silicón', sizeLabel: 'PQÑ', unitsPerPack: 100, packsPerBox: 20, price: 64.0, categorySlug: 'adhesivos', stockBoxes: 4, stockPacks: 1, stockMin: 3, stockMax: 25 },
  { id: 'prod-ad-005', sku: 'AD-SIL-PEL-GRN', name: 'Silicón Pelikan GRN', brand: 'Pelikan', itemType: 'Silicón', sizeLabel: 'GRN', unitsPerPack: 100, packsPerBox: 20, price: 68.0, categorySlug: 'adhesivos', stockBoxes: 3, stockPacks: 0, stockMin: 2, stockMax: 20 },
  { id: 'prod-ad-006', sku: 'AD-CIN-DEV-PQN', name: 'Cinta Adhesiva Devek PQÑ', brand: 'Devek', itemType: 'Cinta adhesiva', sizeLabel: 'PQÑ', unitsPerPack: 24, packsPerBox: 48, price: 27.0, categorySlug: 'adhesivos', stockBoxes: 14, stockPacks: 10, stockMin: 10, stockMax: 75 },
  { id: 'prod-ad-007', sku: 'AD-CIN-JAN-MED', name: 'Cinta Adhesiva Janel MED', brand: 'Janel', itemType: 'Cinta adhesiva', sizeLabel: 'MED', unitsPerPack: 24, packsPerBox: 48, price: 29.0, categorySlug: 'adhesivos', stockBoxes: 12, stockPacks: 8, stockMin: 9, stockMax: 70 }
];

const users = [
  { id: 'user-admin-demo', name: 'Administrador Demo', email: 'admin@papeleria.local', role: 'admin', password: 'Admin1234!' },
  { id: 'user-customer-demo', name: 'Cliente Demo', email: 'cliente@papeleria.local', role: 'customer', password: 'Cliente1234!' }
];

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

async function main() {
  await db.batch(schemaSql);

  const now = new Date().toISOString();
  const categoryIds = new Map();

  for (const category of categories) {
    categoryIds.set(category.slug, category.id);
    await db.request()
      .input('id', sql.NVarChar(64), category.id)
      .input('ruta', sql.NVarChar(100), category.slug)
      .input('nombre', sql.NVarChar(120), category.name)
      .input('colorAcento', sql.NVarChar(32), category.accentColor)
      .input('creadoEn', sql.DateTime2, now)
      .input('actualizadoEn', sql.DateTime2, now)
      .query('INSERT INTO [Categoria] (id, ruta, nombre, colorAcento, creadoEn, actualizadoEn) VALUES (@id, @ruta, @nombre, @colorAcento, @creadoEn, @actualizadoEn)');
  }

  for (const product of products) {
    const categoryId = categoryIds.get(product.categorySlug);

    if (!categoryId) {
      throw new Error(`Categoria no encontrada para el producto ${product.sku}`);
    }

    await db.request()
      .input('id', sql.NVarChar(64), product.id)
      .input('codigoSku', sql.NVarChar(64), product.sku)
      .input('nombre', sql.NVarChar(120), product.name)
      .input('marca', sql.NVarChar(80), product.brand)
      .input('tipoArticulo', sql.NVarChar(80), product.itemType ?? null)
      .input('etiquetaTamano', sql.NVarChar(80), product.sizeLabel ?? null)
      .input('etiquetaColor', sql.NVarChar(80), product.colorLabel ?? null)
      .input('unidadesPorPaquete', sql.Int, product.unitsPerPack ?? null)
      .input('paquetesPorCaja', sql.Int, product.packsPerBox ?? null)
      .input('precio', sql.Decimal(10, 2), product.price)
      .input('cajasStock', sql.Int, product.stockBoxes ?? 0)
      .input('paquetesStock', sql.Int, product.stockPacks ?? 0)
      .input('stockMinimo', sql.Int, product.stockMin ?? 5)
      .input('stockMaximo', sql.Int, product.stockMax ?? 100)
      .input('categoriaId', sql.NVarChar(64), categoryId)
      .input('creadoEn', sql.DateTime2, now)
      .input('actualizadoEn', sql.DateTime2, now)
      .query(`INSERT INTO [Producto] (
        id, codigoSku, nombre, marca, tipoArticulo, etiquetaTamano, etiquetaColor, unidadesPorPaquete, paquetesPorCaja, precio, cajasStock, paquetesStock, stockMinimo, stockMaximo, categoriaId, creadoEn, actualizadoEn
      ) VALUES (@id, @codigoSku, @nombre, @marca, @tipoArticulo, @etiquetaTamano, @etiquetaColor, @unidadesPorPaquete, @paquetesPorCaja, @precio, @cajasStock, @paquetesStock, @stockMinimo, @stockMaximo, @categoriaId, @creadoEn, @actualizadoEn)`);
  }

  for (const user of users) {
    await db.request()
      .input('id', sql.NVarChar(64), user.id)
      .input('nombre', sql.NVarChar(120), user.name)
      .input('correo', sql.NVarChar(255), user.email)
      .input('rol', sql.NVarChar(20), user.role)
      .input('hashContrasena', sql.NVarChar(255), hashPassword(user.password))
      .input('creadoEn', sql.DateTime2, now)
      .input('actualizadoEn', sql.DateTime2, now)
      .query('INSERT INTO [Usuario] (id, nombre, correo, rol, hashContrasena, creadoEn, actualizadoEn) VALUES (@id, @nombre, @correo, @rol, @hashContrasena, @creadoEn, @actualizadoEn)');
  }

  console.log(`✓ Base de datos creada y poblada con ${categories.length} categorías, ${products.length} productos y ${users.length} usuarios`);
}

main()
  .catch((error) => {
    console.error('✗ Error al sembrar la base de datos');
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });