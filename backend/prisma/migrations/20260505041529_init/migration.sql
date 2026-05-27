CREATE TABLE [Categoria] (
    [id] NVARCHAR(64) NOT NULL,
    [ruta] NVARCHAR(100) NOT NULL,
    [nombre] NVARCHAR(120) NOT NULL,
    [colorAcento] NVARCHAR(32) NOT NULL,
    [creadoEn] DATETIME2 NOT NULL CONSTRAINT [Categoria_creadoEn_df] DEFAULT SYSUTCDATETIME(),
    [actualizadoEn] DATETIME2 NOT NULL,
    CONSTRAINT [Categoria_pkey] PRIMARY KEY ([id])
);

CREATE TABLE [Producto] (
    [id] NVARCHAR(64) NOT NULL,
    [codigoSku] NVARCHAR(64) NOT NULL,
    [nombre] NVARCHAR(120) NOT NULL,
    [marca] NVARCHAR(80) NOT NULL,
    [tipoArticulo] NVARCHAR(80),
    [etiquetaTamano] NVARCHAR(80),
    [etiquetaColor] NVARCHAR(80),
    [unidadesPorPaquete] INT,
    [paquetesPorCaja] INT,
    [cajasStock] INT NOT NULL CONSTRAINT [Producto_cajasStock_df] DEFAULT 0,
    [paquetesStock] INT NOT NULL CONSTRAINT [Producto_paquetesStock_df] DEFAULT 0,
    [stockMinimo] INT NOT NULL CONSTRAINT [Producto_stockMinimo_df] DEFAULT 5,
    [stockMaximo] INT NOT NULL CONSTRAINT [Producto_stockMaximo_df] DEFAULT 100,
    [precio] DECIMAL(10,2) NOT NULL,
    [categoriaId] NVARCHAR(64) NOT NULL,
    [creadoEn] DATETIME2 NOT NULL CONSTRAINT [Producto_creadoEn_df] DEFAULT SYSUTCDATETIME(),
    [actualizadoEn] DATETIME2 NOT NULL,
    CONSTRAINT [Producto_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [Producto_categoriaId_fkey] FOREIGN KEY ([categoriaId]) REFERENCES [Categoria]([id]) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX [Categoria_ruta_key] ON [Categoria]([ruta]);
CREATE UNIQUE INDEX [Producto_codigoSku_key] ON [Producto]([codigoSku]);
CREATE INDEX [Producto_nombre_idx] ON [Producto]([nombre]);
CREATE INDEX [Producto_marca_idx] ON [Producto]([marca]);
CREATE INDEX [Producto_categoriaId_idx] ON [Producto]([categoriaId]);

CREATE TABLE [Usuario] (
    [id] NVARCHAR(64) NOT NULL,
    [nombre] NVARCHAR(120) NOT NULL,
    [correo] NVARCHAR(255) NOT NULL,
    [rol] NVARCHAR(20) NOT NULL CONSTRAINT [Usuario_rol_df] DEFAULT 'customer',
    [hashContrasena] NVARCHAR(255) NOT NULL,
    [creadoEn] DATETIME2 NOT NULL CONSTRAINT [Usuario_creadoEn_df] DEFAULT SYSUTCDATETIME(),
    [actualizadoEn] DATETIME2 NOT NULL,
    CONSTRAINT [Usuario_pkey] PRIMARY KEY ([id])
);

CREATE UNIQUE INDEX [Usuario_correo_key] ON [Usuario]([correo]);
CREATE INDEX [Usuario_rol_idx] ON [Usuario]([rol]);

CREATE TABLE [Pedido] (
    [id] NVARCHAR(64) NOT NULL,
    [numeroPedido] NVARCHAR(50) NOT NULL,
    [nombreCliente] NVARCHAR(120) NOT NULL,
    [correoCliente] NVARCHAR(255) NOT NULL,
    [telefonoCliente] NVARCHAR(40),
    [subtotal] DECIMAL(10,2) NOT NULL,
    [impuesto] DECIMAL(10,2) NOT NULL,
    [total] DECIMAL(10,2) NOT NULL,
    [estado] NVARCHAR(20) NOT NULL CONSTRAINT [Pedido_estado_df] DEFAULT 'pending',
    [notas] NVARCHAR(MAX),
    [creadoEn] DATETIME2 NOT NULL CONSTRAINT [Pedido_creadoEn_df] DEFAULT SYSUTCDATETIME(),
    [actualizadoEn] DATETIME2 NOT NULL,
    CONSTRAINT [Pedido_pkey] PRIMARY KEY ([id])
);

CREATE UNIQUE INDEX [Pedido_numeroPedido_key] ON [Pedido]([numeroPedido]);
CREATE INDEX [Pedido_correoCliente_idx] ON [Pedido]([correoCliente]);
CREATE INDEX [Pedido_estado_idx] ON [Pedido]([estado]);
CREATE INDEX [Pedido_creadoEn_idx] ON [Pedido]([creadoEn]);

CREATE TABLE [ItemPedido] (
    [id] NVARCHAR(64) NOT NULL,
    [pedidoId] NVARCHAR(64) NOT NULL,
    [productoId] NVARCHAR(64) NOT NULL,
    [cantidad] INT NOT NULL,
    [precioUnitario] DECIMAL(10,2) NOT NULL,
    [subtotal] DECIMAL(10,2) NOT NULL,
    [creadoEn] DATETIME2 NOT NULL CONSTRAINT [ItemPedido_creadoEn_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [ItemPedido_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [ItemPedido_pedidoId_fkey] FOREIGN KEY ([pedidoId]) REFERENCES [Pedido]([id]) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT [ItemPedido_productoId_fkey] FOREIGN KEY ([productoId]) REFERENCES [Producto]([id]) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX [ItemPedido_pedidoId_idx] ON [ItemPedido]([pedidoId]);
CREATE INDEX [ItemPedido_productoId_idx] ON [ItemPedido]([productoId]);
